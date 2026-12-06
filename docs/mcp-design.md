# Clearpath MCP server: design

Status: **draft, not built yet.** This settles the tool list, auth and backend shape so the MCP server becomes a thin layer once the backend is in place.

<br>

## Goal

Let a reviewer or submitter work with Clearpath from an AI client (Claude, Claude Code, etc.): see their queue, read an asset with its checklist and comments, and look up the audit trail. **Read-only:** the AI client can look but never change anything. It acts **as the signed-in user**, so it sees exactly what that user sees in the web app.

<br>

## Key principle: the database already enforces the rules

The core schema (`supabase/migrations/20261205120000_core_schema.sql`) enforces the permission matrix and the hard rules in triggers and RLS: `can()`, `reviews_guard`, `checklist_guard`, separation of duties, immutable versions, the append-only audit log. So the MCP server doesn't re-implement permissions. It passes the user's JWT through, and Postgres says yes or no.

> ⚠️ **Never use the service-role key in the MCP server.** The guards are written as `if uid is not null and not can(...)`. With the service role, `auth.uid()` is null and **every permission check and separation-of-duties check is skipped**. Every MCP request has to use a Supabase client authenticated as the end user.

<br>

## Architecture

```
AI client ──HTTPS + Bearer token──▶ src/app/api/mcp/route.ts   (Streamable HTTP transport)
                                         │
                                         ▼
                                src/lib/services/*            ◀── server actions (web UI) call the same functions
                                         │
                                         ▼
                           Supabase (as the user) ── RLS + triggers + audit
```

- **Runs inside this Next.js app** as one route handler, deployed to Vercel with the app. No separate service.
- **Transport:** Streamable HTTP (current MCP spec). Candidate libraries: `@modelcontextprotocol/sdk` directly, or Vercel's `mcp-handler` wrapper. Pick one when building, and check the Next 16 route-handler docs in `node_modules/next/dist/docs/` first.
- **Stateless:** no session storage on our side. Each request carries its bearer token.

<br>

## Auth

**Decision:** users connect by signing in to Clearpath in the browser. The MCP client receives an OAuth token for that user and every tool call runs as them. Users never paste tokens or API keys.

### The connect flow

```
1. User adds the server in their AI client:  https://<app>/api/mcp
2. Client calls /api/mcp with no token  ──▶  401 + WWW-Authenticate: Bearer resource_metadata=".../.well-known/oauth-protected-resource"
3. Client reads the metadata, finds the authorization server, registers itself (dynamic client registration)
4. Client opens the browser:  /oauth/authorize?client_id=…&code_challenge=…   (PKCE)
5. Not signed in?  The proxy sends the user to  /login?next=/oauth/consent?…   (existing behavior)
6. User signs in with the normal Clearpath login and lands on /oauth/consent:
      "Claude wants to act as Jane Doe (Reviewer) in Clearpath.  [Allow] [Deny]"
7. Allow ──▶ redirect back to the client with an authorization code
8. Client exchanges the code (+ PKCE verifier) for an access token + refresh token
9. Every MCP request:  Authorization: Bearer <access token>  ──▶  runs as Jane, under RLS, sees what Jane sees
```

The user sees a browser tab: Clearpath login (skipped if already signed in), then one Allow screen. The session lasts 1 hour (see Decided), after which the client sends the user through this flow again.

### Who issues the tokens

- **Preferred: Supabase Auth's OAuth 2.1 server.** Supabase hosts the authorize, token, registration and discovery endpoints. We build only the **consent page** (`/oauth/consent`), which reads the pending authorization and approves or denies it for the signed-in user. Tokens are ordinary Supabase JWTs, so RLS, `auth.uid()` and every trigger work unchanged. **Verify before building:** the feature's current status, that it supports dynamic client registration (the AI clients need it), the exact consent-page SDK calls, and whether tokens carry a `client_id` claim (needed to enforce read-only in the database; see Tools).
- **Fallback: our own authorization server** in route handlers (`/oauth/authorize`, `/oauth/token`, `/oauth/register`, metadata). It runs the same login and consent screens, then issues and refreshes Supabase sessions. More code and more security surface; only if the Supabase feature doesn't fit.

### Changes needed in this app

- **Proxy exceptions (`src/lib/supabase/proxy.ts`):** today every route except `/login` redirects signed-out requests to `/login`. That would break the flow: `/api/mcp` must answer **`401` with the `WWW-Authenticate` header**, not a redirect, and `/.well-known/*` (plus any `/oauth/token` and `/oauth/register` routes in the fallback) must be public. `/oauth/consent` *should* keep the redirect: that's what sends a signed-out user to login and back.
- **`/oauth/consent` page:** shows the client name, the user's name and roles, what it will be able to do (read-only access to what they can see in Clearpath), and Allow / Deny.
- **Connected apps (later):** a settings section listing connected AI clients with a Revoke button. Signing out of the web app does not revoke an MCP token by itself.

### Per request

Verify the token (`supabase.auth.getClaims()`), then build a Supabase client with `global.headers.Authorization = "Bearer <token>"`. RLS and `auth.uid()` then behave exactly as they do on the web. Inactive users (`profiles.active = false`) already get no roles from `my_roles()`, so they can do nothing even with a valid token. The route should also refuse them outright.

### Who gets access (open question)

Probably every internal role. Whether **affiliates** get MCP access at v1 is a policy call, and is easy to gate in the route: reject any user whose only role is `affiliate`.

<br>

## Service layer (do this in the backend now)

Put every backend operation in a plain function that takes a context, rather than inside a form-bound server action. Server actions and MCP tools both become ~5-line wrappers. The MCP server only ever calls the read functions; the write functions serve the web app.

```
src/lib/services/
  context.ts      // type Ctx = { db: SupabaseClient<Database>; user: SessionUser; client: "web" | "mcp" }
  errors.ts       // ServiceError + mapping from Postgres errors
  queue.ts        // listQueue(ctx, filters)
  assets.ts       // getAsset(ctx, code), listVersions, searchLibrary, getFileUrl
  reviews.ts      // triage, requestChanges, escalate, resolveEscalation, approveBrand, signOff, publish, pull, withdraw
  checklist.ts    // setChecklistResult(ctx, itemId, result, note)
  comments.ts     // addComment, resolveComment
  audit.ts        // getAuditTrail(ctx, filters)
  notifications.ts
```

- **Context builders:** `ctxFromCookies()` for server actions and pages (wraps today's `createClient()`), and `ctxFromBearer(token)` for the MCP route.
- **`getSessionUser`** (`src/lib/current-user.ts`) builds its own cookie client right now. Refactor it to take a `db` argument so both context builders can share it.
- **Errors:** the DB raises readable messages. Map the SQLSTATE codes to typed errors and pass the message through:

  | SQLSTATE | Meaning | `ServiceError.code` |
  |---|---|---|
  | `42501` insufficient_privilege | permission matrix said no | `forbidden` |
  | `23514` check_violation | hard rule (blockers open, read-only stage, missing note) | `invalid` |
  | `P0001` raise_exception (no errcode) | other trigger rule (separation of duties, escalation reason) | `invalid` |
  | no row / RLS hid it | not found or not visible | `not_found` |

  MCP tools return these as `isError: true` results carrying the message, so the model can tell the user *why* (for example "Cannot approve: 2 blocker(s) open").
- **Inputs:** zod schemas built from `src/lib/supabase/database.types.ts` enums, shared by the forms and the MCP tools.
- **IDs:** tools accept the human asset code (`AST-1042`) and the service resolves it. Models handle codes far better than UUIDs.

<br>

## Tools

Each tool lists its permission key. **Decision: users see only the tools they can use.**

- `tools/list` is built per request from the caller's effective permissions (`getSessionUser().perms`, the best scope across their roles). A tool appears if its key is `on` (allowed) or `own` (own/assigned only). Tools with no key (`whoami`, `list_notifications`) always appear.
- **`own` scope:** the tool appears, but the DB still refuses it for assets that aren't the user's. The tool description says so, e.g. "Only works on reviews assigned to you."
- **The DB stays the authority.** Hiding a tool is for the user's experience, not for security. A client that calls a hidden tool by name gets a `forbidden` error or no rows, because RLS hides what the user can't see.
- **Permission changes:** the server is stateless, so the next `tools/list` reflects new roles. Clients usually cache the list per session; reconnecting refreshes it.

### Read-only tools (the whole MCP surface)

**Decision: the MCP server is read-only.** It has no tools that change data. All tools are annotated `readOnlyHint: true`.

| Tool | Permission | Inputs | Returns |
|---|---|---|---|
| `whoami` | — | — | name, roles, effective permissions |
| `list_queue` | `asset.view` | `stage[]?`, `risk_tier?`, `assigned_to_me?`, `product?`, `channel?`, `overdue?`, `limit?` | code, title, stage, risk tier, assignee, due date, days in stage |
| `get_asset` | `asset.view` | `code`, `version?` | asset, current version, review (stage, visited stages, sign-offs), checklist items with results, open comment threads, disclosures |
| `list_versions` | `asset.view` | `code` | version history with change type and summary |
| `search_library` | `asset.view` | `query?`, `product?`, `channel?`, `stage?`, `promo_ending_before?` | matching assets |
| `get_audit_trail` | `audit.export` | `code?`, `actor?`, `action?`, `since?`, `until?` | audit events (who, roles at the time, action, before/after) |
| `list_notifications` | — | `unread_only?` | the user's notifications |

**Resource:** `clearpath://assets/{code}/v{n}` returns the asset file (PDF, PNG, JPEG, HTML) via a short-lived signed URL from the private `asset-files` bucket. The storage policy already checks `can('asset.view', …)`. This lets the model read the creative itself, which is the most useful AI capability here (for example checking disclosures against the checklist).

### Not available over MCP

Every action that changes data stays in the web UI: comments, checklist results, triage, request changes, escalation, brand approval, final sign-off, publish, pull, withdraw, submit, template edits and permission management. A compliance product can then say plainly that an AI client can look but never act; every change in the audit trail was made by a person in the web app.

If writes are ever added, the earlier draft's candidates were the routine review steps (comments, checklist results, triage, request changes, escalation), with sign-off, publish, pull and withdraw kept human-only regardless.

### Enforcing read-only in the database, not just in the tool list

The MCP server offering only read tools is not enough on its own. The OAuth access token is a **full Supabase session for the user**, so anyone holding it, including a misbehaving or compromised AI client, could call Supabase's REST API directly and write anything that user's roles allow.

To make read-only a guarantee rather than a convention:

1. **Identify MCP tokens in Postgres.** If Supabase's OAuth tokens carry a client-id claim (to verify; see Auth), add `public.is_mcp_session()` that reads it from `auth.jwt()`.
2. **Add restrictive policies:** for every table, an `as restrictive` RLS policy on insert, update and delete with `using / with check (not public.is_mcp_session())`, plus the same check in the `asset-files` storage upload policy. Restrictive policies are ANDed with the existing ones, so the web app is unaffected.
3. **Test it:** with an MCP-issued token, a direct REST insert into `comments` and an update of `review_checklist_items` must both fail.

If the tokens can't be told apart from web sessions, the fallback is the custom authorization server, which would issue its own scoped token carrying a claim we define.

### Prompts (optional, later)

- `review_asset(code)`: loads the asset, its file and checklist, and walks the reviewer through each open item with the regulation and guidance text.
- `my_day`: summarizes the user's queue, overdue items, expiring promos and mentions.

<br>

## Audit

With a read-only MCP server, AI clients never write audit events, so the earlier plan to label audit events by client (`audit_events.client`) is dropped.

### MCP access log

**Decision:** every MCP tool call and resource read is logged: who pulled what into an AI client, and when. It goes in its own append-only table, so `audit_events` keeps meaning "changes".

```sql
create table public.mcp_access_log (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references public.profiles (id),
  user_roles   public.app_role[] not null,           -- roles at the time, like audit_events
  client_id    text,                                 -- OAuth client (e.g. Claude), if the token carries it
  tool         text not null,                        -- 'get_asset', 'list_queue', 'resource:asset_file', ...
  arguments    jsonb not null default '{}',          -- the tool inputs (filters, search text, codes)
  asset_ids    uuid[] not null default '{}',         -- every asset whose data was returned
  result_count int,
  outcome      text not null check (outcome in ('ok', 'forbidden', 'invalid', 'not_found', 'error')),
  created_at   timestamptz not null default now()
);
create index on public.mcp_access_log (user_id, created_at desc);
create index on public.mcp_access_log using gin (asset_ids);

-- Append-only, like audit_events.
create trigger mcp_access_log_append_only
  before update or delete on public.mcp_access_log
  for each row execute function public.forbid_change();
```

**Writing the log.** Logging is a write, and the restrictive policies block writes from MCP tokens. So entries go through one `security definer` function, `public.log_mcp_access(tool, arguments, asset_ids, result_count, outcome)`, which fills `user_id` from `auth.uid()`, `user_roles` from `my_roles()` and `client_id` from the token. The table itself gets **no** insert, update or delete grants.
- Users can't forge entries for someone else, because identity comes from the token.
- Anyone holding an MCP token could call the function directly and add junk entries *about themselves*. Low risk, and noted here.
- The service-role key still isn't used.

**When the route logs:**
- After each call, success or failure. A refused call (`forbidden`) is worth recording too.
- **Fail closed:** if the log write fails, the tool returns an error instead of the data. For a compliance tool, unlogged access shouldn't happen.
- `asset_ids` records every asset in the response, including each row of `list_queue` and `search_library`. That's what lets someone answer "which AI sessions saw AST-1042?" Results are capped by `limit`, so arrays stay bounded.

**Who can read it.** RLS select policy: `public.can('audit.export')`, the same people who can see the audit trail (reviewer, legal, principal, admin). Users can't see their own entries unless they hold that permission.

**In the UI.** An "AI access" tab next to the audit trail (filter by user, asset, date), and an "AI access" section on each asset's history, using the `asset_ids` index. Include it in audit exports.

**Retention.** Same as the audit trail. No deletion path; rows are append-only.

<br>

## Testing

- **MCP Inspector** (`npx @modelcontextprotocol/inspector`) against `http://localhost:3000/api/mcp`.
- **Claude Code:** `claude mcp add --transport http clearpath http://localhost:3000/api/mcp`.
- **Visibility tests per role:** with the seed users, check that each role sees exactly what the matrix in `part-2-design.md` allows. Submitters and affiliates see only their own assets (`asset.view` is own-only for them), and only reviewer, legal, principal and admin get `get_audit_trail`.
- **Read-only tests:** with an MCP-issued token, direct REST and storage writes are refused (see "Enforcing read-only in the database").
- **Logging tests:** each tool call writes one `mcp_access_log` row with the right user, roles and asset ids; a refused call is logged as `forbidden`; updates and deletes on the log fail; only `audit.export` roles can read it; if logging fails, the tool returns an error rather than the data.
- **Before the backend exists:** the tools can return data from `src/lib/mock-data.ts` behind the same service function signatures, to exercise the transport and the client UX early.

<br>

## Build order

1. ☐ Service layer + `Ctx` + error mapping (alongside the backend work)
2. ☐ zod schemas from `database.types.ts`
3. ☐ MCP route with bearer-token auth (local testing with a pasted token first) + per-user `tools/list` filtering
4. ☐ Read-only tools + asset file resource
5. ☐ OAuth: proxy exceptions, protected-resource metadata, `/oauth/consent` page, Supabase OAuth server (or fallback)
6. ☐ Database read-only enforcement for MCP tokens (`is_mcp_session()` + restrictive policies)
7. ☐ `mcp_access_log` migration + `log_mcp_access()` + logging in the route (fail closed)
8. ☐ Per-role visibility tests + read-only tests + logging tests
9. ☐ "AI access" views in the audit trail and asset history; include in exports
10. ☐ Prompts

<br>

## Open questions

- Do affiliates get MCP access at v1?

## Decided

- **Session lifetime: 1 hour** (2026-12-05). Access tokens expire after 1 hour (Supabase default) and the session has a 1-hour absolute lifetime, so an MCP connection asks the user to sign in again in the browser every hour. Refresh-token rotation stays on (required by OAuth 2.1 for public clients). To verify: whether Supabase's session time-box can apply to OAuth (MCP) sessions only. If it is project-wide, web users would also be signed out hourly, and we'd need to accept that or enforce the 1-hour limit for MCP tokens in our own route instead (e.g. reject tokens whose session started more than an hour ago).

- **Every MCP tool call and resource read is logged** to the append-only `mcp_access_log`, fail closed (2026-12-05).
- **The MCP server is read-only** (2026-12-05). No write tools. Enforced in the database for MCP tokens, not only by the tool list.
- `tools/list` shows only the tools the user's roles allow (2026-12-05).
- Users connect by signing in to Clearpath in the browser (OAuth); tool calls run as that user (2026-12-05).
