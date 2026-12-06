# Clearpath MCP server: design

Status: **draft, not built yet.** This settles the tool list, auth and backend shape so the MCP server becomes a thin layer once the backend is in place.

<br>

## Goal

Let a reviewer or submitter work with Clearpath from an AI client (Claude, Claude Code, etc.): see their queue, read an asset with its checklist and comments, look up the audit trail, and handle routine review steps. The client acts **as the signed-in user**: same roles, same permission matrix, same audit trail.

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
9. Every MCP request:  Authorization: Bearer <access token>  ──▶  runs as Jane, under RLS, audited as Jane
```

The user sees a browser tab: Clearpath login (skipped if already signed in), then one Allow screen. After that the AI client refreshes the token on its own.

### Who issues the tokens

- **Preferred: Supabase Auth's OAuth 2.1 server.** Supabase hosts the authorize, token, registration and discovery endpoints. We build only the **consent page** (`/oauth/consent`), which reads the pending authorization and approves or denies it for the signed-in user. Tokens are ordinary Supabase JWTs, so RLS, `auth.uid()` and every trigger work unchanged. **Verify before building:** the feature's current status, that it supports dynamic client registration (the AI clients need it), the exact consent-page SDK calls, and whether tokens carry a `client_id` claim (useful for the audit label below).
- **Fallback: our own authorization server** in route handlers (`/oauth/authorize`, `/oauth/token`, `/oauth/register`, metadata). It runs the same login and consent screens, then issues and refreshes Supabase sessions. More code and more security surface; only if the Supabase feature doesn't fit.

### Changes needed in this app

- **Proxy exceptions (`src/lib/supabase/proxy.ts`):** today every route except `/login` redirects signed-out requests to `/login`. That would break the flow: `/api/mcp` must answer **`401` with the `WWW-Authenticate` header**, not a redirect, and `/.well-known/*` (plus any `/oauth/token` and `/oauth/register` routes in the fallback) must be public. `/oauth/consent` *should* keep the redirect: that's what sends a signed-out user to login and back.
- **`/oauth/consent` page:** shows the client name, the user's name and roles, what it will be able to do (read, plus the Tier 2 writes their roles allow), and Allow / Deny.
- **Connected apps (later):** a settings section listing connected AI clients with a Revoke button. Signing out of the web app does not revoke an MCP token by itself.

### Per request

Verify the token (`supabase.auth.getClaims()`), then build a Supabase client with `global.headers.Authorization = "Bearer <token>"`. RLS and `auth.uid()` then behave exactly as they do on the web. Inactive users (`profiles.active = false`) already get no roles from `my_roles()`, so they can do nothing even with a valid token. The route should also refuse them outright.

### Who gets access (open question)

Probably every internal role. Whether **affiliates** get MCP access at v1 is a policy call, and is easy to gate in the route: reject any user whose only role is `affiliate`.

<br>

## Service layer (do this in the backend now)

Put every backend operation in a plain function that takes a context, rather than inside a form-bound server action. Server actions and MCP tools both become ~5-line wrappers.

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
- **The DB stays the authority.** Hiding a tool is for the user's experience, not for security. A client that calls a hidden tool by name gets the same `forbidden` error from the database.
- **Permission changes:** the server is stateless, so the next `tools/list` reflects new roles. Clients usually cache the list per session; reconnecting refreshes it.

### Tier 1: read-only (v1)

All annotated `readOnlyHint: true`.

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

### Tier 2: routine review writes (v1.1)

Annotated `readOnlyHint: false`, `destructiveHint: false`.

| Tool | Permission | Inputs | Notes |
|---|---|---|---|
| `add_comment` | `comment.create` | `code`, `body`, `parent_id?`, `checklist_item_id?`, `mentions?` | Comments can't be edited after posting (DB rule) |
| `resolve_comment` | `comment.create` | `comment_id`, `resolved` | |
| `set_checklist_result` | `checklist.complete` | `item_id`, `result` (`pass`/`fail`/`na`/`pending`), `note?` | `fail` needs a note; blocked on your own submission |
| `triage_review` | `review.triage` | `code`, `risk_tier?`, `assignee?`, `due_date?`, `start_review?` | `start_review` moves it to `checklist_review` |
| `request_changes` | `review.request_changes` | `code`, `summary` | moves to `revisions` and posts `summary` as a comment |
| `escalate_to_legal` | `review.escalate` | `code`, `reason` | reason required (DB rule) |
| `resolve_escalation` | `review.resolve_escalation` | `code`, `outcome` (`back_to_review`/`to_signoff`), `note` | |

### Excluded from MCP (decision)

These stay in the web UI, where a human makes the call on screen. All are irreversible or outward-facing, and a compliance product should be able to say plainly that an AI client cannot take them.

| Action | Permission | Why excluded |
|---|---|---|
| Final sign-off (locks asset) | `review.approve_final` | Regulatory sign-off; locks the asset permanently |
| Publish | `asset.publish` | Puts creative in market |
| Pull / expire | `asset.pull` | Irreversible stage change |
| Brand approval | `review.approve_brand` | Sign-off; revisit later |
| Withdraw | `asset.withdraw` | Irreversible stage change |
| Submit / new version | `asset.submit` | Needs a file upload; awkward over MCP. Revisit later |
| Edit templates, manage permissions | `template.edit`, `admin.permissions` | Admin surface |

Excluding these from the MCP server is a product decision. The DB would still enforce them correctly if they were added.

### Prompts (optional, later)

- `review_asset(code)`: loads the asset, its file and checklist, and walks the reviewer through each open item with the regulation and guidance text.
- `my_day`: summarizes the user's queue, overdue items, expiring promos and mentions.

<br>

## Audit: record which client made the change

Audit events are written by `write_audit()` inside triggers, so the app can't pass extra fields directly. Proposed:

1. Add a column: `alter table public.audit_events add column client text not null default 'web' check (client in ('web', 'mcp', 'system'));`
2. The MCP route's Supabase client sends a header, `x-clearpath-client: mcp`.
3. `write_audit()` reads it from PostgREST's request context:
   `coalesce(current_setting('request.headers', true)::json ->> 'x-clearpath-client', 'web')`, and writes `'system'` when `auth.uid()` is null.

Caveat: the header is self-reported. That's acceptable for labeling, because only our MCP route sets `mcp`. If OAuth tokens carry a client-id claim, reading that from `auth.jwt()` is stronger and can't be spoofed. Prefer it if Supabase's OAuth tokens include one.

Show the label in the audit-trail UI ("via AI client") and include it in exports.

<br>

## Testing

- **MCP Inspector** (`npx @modelcontextprotocol/inspector`) against `http://localhost:3000/api/mcp`.
- **Claude Code:** `claude mcp add --transport http clearpath http://localhost:3000/api/mcp`.
- **Permission tests per role:** with the seed users, check that each Tier 2 tool succeeds or fails exactly as the matrix in `part-2-design.md` says. Include separation of duties (a reviewer can't check items on their own submission) and read-only stages (no checklist edits after `locked`).
- **Before the backend exists:** Tier 1 tools can return data from `src/lib/mock-data.ts` behind the same service function signatures, to exercise the transport and the client UX early.

<br>

## Build order

1. ☐ Service layer + `Ctx` + error mapping (alongside the backend work)
2. ☐ zod schemas from `database.types.ts`
3. ☐ `audit_events.client` migration + `write_audit()` change
4. ☐ MCP route with bearer-token auth (local testing with a pasted token first) + per-user `tools/list` filtering
5. ☐ Tier 1 tools + asset file resource
6. ☐ OAuth: proxy exceptions, protected-resource metadata, `/oauth/consent` page, Supabase OAuth server (or fallback)
7. ☐ Per-role permission tests
8. ☐ Tier 2 tools
9. ☐ Prompts

<br>

## Open questions

- Do affiliates get MCP access at v1?
- Ship Tier 2 writes at launch, or start read-only?
- Should brand approval stay human-only permanently, or move into Tier 2 later?
- How long should MCP access tokens and refresh tokens live? Shorter is safer for a compliance tool; longer means fewer re-logins.

## Decided

- `tools/list` shows only the tools the user's roles allow (2026-12-05).
- Users connect by signing in to Clearpath in the browser (OAuth); tool calls run as that user (2026-12-05).
