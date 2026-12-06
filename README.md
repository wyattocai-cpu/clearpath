# Clearpath

## Dev process

The research and design thinking behind this project:

1. [Part 1 — Research](docs/part-1-research.md): compliance requirements by product, user roles, the approval flow, and pain points.
2. [Part 2 — Design](docs/part-2-design.md): stack choices and page structure.
3. [Part 3 — Backend](docs/part-3-backend.md): business logic.
4. [Part 4 — Revisions](docs/part-4-revisions.md): Testing, refining, and improving the product.


## Demo Password
<br>
`clearpath-demo-6e54d8`

## What it does

Clearpath is an internal tool for getting financial marketing assets through compliance review.

- **Submitters** upload an asset; an AI pre-check flags likely problems before a person sees it. They follow progress on My submissions, nudge reviewers, and upload new versions when changes are requested.
- **Reviewers** pick up submissions from the Queue, work through a product-specific checklist, comment on the asset (or a highlighted area of it), @mention colleagues, and approve, request changes or escalate.
- **Legal** resolves escalations; **principals** give final sign-off, which locks the version; **brand** gives brand approval; **admins** manage permissions.
- Every action is in the audit trail (exportable as CSV). Email notifications go out when someone has something to do.
- Press **?** anywhere in the app for help.

Row-level security and triggers in Postgres decide who sees and does what, following the Permissions matrix. Separation of duties is enforced in the database: nobody triages, reviews or approves their own submission, reviewers can't submit, and review records can only be written by the action that sets them. The app hides or greys out anything you can't do.

## Getting started

### Prerequisites

- Node.js 22 (`nvm use` picks it up from `.nvmrc`)
- [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started): `brew install supabase/tap/supabase`
- [Vercel CLI](https://vercel.com/docs/cli) (optional): `npm i -g vercel`

### Setup

```bash
nvm use
npm install
cp .env.example .env.local   # then fill in the Supabase values
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and sign in with any demo account listed on the login page.

### Environment variables

| Variable | Needed for |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Everything |
| `SUPABASE_SECRET_KEY` | Server-only work: email outbox, admin actions |
| `ANTHROPIC_API_KEY` | The AI pre-check on new submissions |
| `RESEND_API_KEY` | Sending email (without it, emails are logged instead) |
| `EMAIL_FROM` | Sender address on a domain verified in Resend (defaults to Resend's test sender) |
| `CRON_SECRET` | The daily email-outbox sweep (`/api/cron/email-outbox`, scheduled in `vercel.json`) |
| `NEXT_PUBLIC_SITE_URL` | Links in emails (defaults to the Vercel production URL) |
| `EMAIL_SKIP_DOMAINS` | Domains never emailed (defaults to `clearpath.example`, the demo accounts) |

If you have access to the Vercel project, you can pull env vars instead of copying them by hand:

```bash
vercel link
vercel env pull .env.local
```

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |
| `npm run lint` | Run ESLint |
| `npm run test:e2e` | Playwright end-to-end tests, one spec per role (`e2e/`) |
| `npm run test:e2e:ui` | The same, in Playwright's UI mode |

The e2e tests run against the dev server and the shared demo database, signing in with the demo password (override with `E2E_PASSWORD`).

### Database

Migrations live in `supabase/migrations/`. Apply them to the linked project with `supabase db push`, then regenerate types with `supabase gen types typescript --linked > src/lib/supabase/database.types.ts`.

### Deploying

Production runs on Vercel: `vercel --prod`, or push to `main`.

## Project structure

```
src/
  app/                 # routes (App Router)
    login/             # sign-in (no app shell)
    (app)/             # pages inside the shell: Queue, Workspace, Submissions, New Submission, Library, Pitfalls, Profile, Permissions
    api/               # audit-trail export, email-outbox cron
  components/          # app shell, help, tooltips, dialogs + shared UI kit
  lib/actions/         # server actions (reviews, submissions, AI pre-check, pitfalls, permissions)
  lib/data/            # database queries and mapping
  lib/email/           # notification emails: templates, Resend sender, outbox
  lib/ai/              # AI pre-check (Claude)
  lib/supabase/        # Supabase clients: browser, server, and proxy session refresh
  styles/              # tokens.css + layout/type/color, components, page assembly
  proxy.ts             # runs before each request; refreshes the Supabase session
supabase/
  config.jsonc         # Supabase CLI config
  migrations/          # SQL migrations
  seed.sql             # demo data
e2e/                   # Playwright tests, one spec per role
docs/                  # research and design notes
```
