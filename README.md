# Clearpath

An internal marketing compliance review tool for Clearpath. Marketing assets are submitted, triaged, reviewed against product-specific checklists (TILA, UDAAP, state mortgage rules, affiliate disclosures), signed off, and locked with a full audit trail.

## Tech stack

- **[Next.js](https://nextjs.org)** (App Router, TypeScript) — frontend and server routes
- **Plain CSS + design tokens** (`src/styles/`) — one token sheet, cascade layers per design stage
- **[Supabase](https://supabase.com)** — Postgres, auth, storage (via `@supabase/ssr`)
- **[Vercel](https://vercel.com)** — hosting and deployments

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

Open [http://localhost:3000](http://localhost:3000).

If you have access to the Vercel project, you can pull env vars instead of copying them by hand:

```bash
vercel link
vercel env pull .env.local
```

### Environment variables

| Variable | Where to find it |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → Data API |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase → Project Settings → API Keys |

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |
| `npm run lint` | Run ESLint |

## Database

The schema lives in `supabase/migrations/` and is applied to the hosted project with the Supabase CLI.

```bash
supabase login
supabase link --project-ref <project-ref>     # once per machine
supabase migration new <name>                 # create a migration file
supabase db push                              # apply migrations to the hosted DB
supabase gen types typescript --linked > src/lib/supabase/database.types.ts
```

- `20261205120000_core_schema.sql`: tables, permission helpers, hard-rule triggers (immutable versions, append-only audit trail, publish only after final sign-off, separation of duties), RLS and the `asset-files` storage bucket.
- `20261205120100_reference_data.sql`: permission matrix, products, affiliates, checklist templates, disclosure kinds.
- `supabase/seed.sql`: demo data (15 users across all 7 roles, 30 assets across every stage). Apply with `supabase db push --remote --include-seed`. Demo users have no password.

## Deployment

The GitHub repo is connected to Vercel:

- Pushes to `main` deploy to production.
- Every other branch/PR gets a preview deployment.

Env vars are managed in Vercel → Project → Settings → Environment Variables.

## Project structure

```
src/
  app/                 # routes (App Router)
    login/             # sign-in (no app shell)
    (app)/             # pages inside the shell: Queue, Review Workspace, New Submission, Library, Permissions
  components/          # app shell + shared UI kit
  lib/mock-data.ts     # wireframe data (until pages read from Supabase)
  lib/supabase/        # Supabase clients: browser, server, and proxy session refresh
  styles/              # tokens.css + layout/type/color, components, page assembly
  proxy.ts             # runs before each request; refreshes the Supabase session
supabase/
  config.jsonc         # Supabase CLI config
  migrations/          # SQL migrations
  seed.sql             # demo data
docs/                  # research and design notes
```

## Dev process

The research and design thinking behind this project:

1. [Part 1 — Research](docs/part-1-research.md): compliance requirements by product, user roles, the approval flow, and pain points.
2. [Part 2 — Design](docs/part-2-design.md): stack choices and page structure.


## Demo Password
<br>
`clearpath-demo-6e54d8`
