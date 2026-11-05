# Industry Estimating

Construction estimating for contractors. A job is described in plain words, confirmed as scopes, and priced by a deterministic Cost Engine. The result becomes a professional proposal that the customer can accept online.

## How pricing works

- **The Cost Engine does all the math.** All quantities, waste, labor hours, overhead, markup or margin and tax are computed in `src/lib/engine`, which is pure, unit-tested TypeScript. AI (optional) only interprets scope. Its suggestions are validated against the source text and must be confirmed by the user, and it never sets a price or quantity.
- **No invented numbers.**
  - Missing data shows **PRICE REQUIRED**, **PRODUCTIVITY REQUIRED** or **MEASUREMENT REQUIRED** instead of a guess.
  - The starter catalog's sample prices are fictional and labeled **DEMO DATA** everywhere.
  - DEMO DATA never counts toward confidence or price ranges.
- **Price selection hierarchy** (`selectPrice`), in order:
  1. Project override
  2. Company actual cost
  3. Company saved cost
  4. Recent company supplier price
  5. Verified local observation
  6. Regional reference
  7. National reference
  8. Demo fallback

  Companies can reorder these tiers within rules: company costs always rank above reference data, and demo is always last.
- **Provenance and history.** Price observations are append-only (a database trigger enforces this) and every one carries its source. The only allowed change is verification: verify or reject.
- **Confidence** (High / Medium / Limited / Insufficient data) is calculated only from stored, non-demo observations. It uses:
  - sample count
  - recency
  - source reliability
  - geography
  - dispersion
  - verification
- **Snapshots.** Every estimate freezes the assembly, prices and rates it was built with. "Update to latest catalog" shows a line-by-line diff before anything changes.
- **Markup vs. gross margin** are both supported: price = cost × (1 + markup), or price = cost ÷ (1 − margin).

## Stack

- **Framework:** Next.js (App Router), React and TypeScript.
- **UI:** Tailwind CSS, shadcn/ui, Lucide icons, Recharts.
- **Forms:** React Hook Form with Zod validation.
- **Database:** PostgreSQL through postgres.js. Every tenant query runs under Row Level Security (`withTenant` sets `role authenticated` and the JWT claims).
- **Supabase (optional):** Auth, Storage and Google sign-in.
- **Optional integrations:** Anthropic (AI scope), Stripe (billing), Resend (email). Each one has a working fallback.

## Getting started

```bash
cp .env.example .env.local          # set DATABASE_URL and SESSION_SECRET
npm install
npm run db:setup                    # apply migrations + seed the catalog and demo company
npm run dev
```

The seed also creates these demo accounts:

| Account | Email | Password |
|---|---|---|
| Contractor (owner) | `demo@industryestimating.com` | `demo-password-2026` |
| Estimator | `estimator@industryestimating.com` | `demo-password-2026` |
| Industry admin (`/admin`) | `admin@industryestimating.com` | `industry-admin-2026` |

These accounts are for local development only. Don't seed them into a public deployment.

### Using Supabase

1. Point `DATABASE_URL` at the Supabase Postgres connection string. Use `DATABASE_PREPARE=false` with the transaction pooler.
2. Run `npm run db:migrate`. The migrations detect Supabase's `auth` schema and use it. On plain Postgres they create a minimal `auth.uid()` shim, so the RLS policies behave the same way.
3. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` to switch sign-in to Supabase Auth.
4. Set `SUPABASE_SERVICE_ROLE_KEY` to store uploads in Supabase Storage.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build / server |
| `npm run typecheck` | Generates route types, then `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run test:unit` | Cost Engine, price selection, confidence, snapshots, review, AI fallback, import validation |
| `npm run test:integration` | RLS isolation tests. **Resets** the database in `TEST_DATABASE_URL` |
| `npm run test:e2e` | Playwright workflows and mobile layout. Needs a build and a seeded DB. Set `PLAYWRIGHT_CHROMIUM_PATH` to use a preinstalled Chromium |
| `npm run data:bls -- --file <oews file>` | Import BLS wages (national, state or metro) as reference labor rates. `--download --year 2024` fetches them directly when `BLS_CONTACT_EMAIL` is set |
| `npm run db:seed:production` | Catalog + one admin from `ADMIN_EMAIL` / `ADMIN_PASSWORD`; no demo accounts |
| `npm run db:migrate` / `db:seed` / `db:reset` | Apply migrations / seed / drop, re-migrate and re-seed (local only) |

## Project layout

| Path | Contents |
|---|---|
| `src/lib/engine/` | Formula parser (no `eval`), units, assembly calculator, pricing, price selection, confidence, snapshot diff, estimate review, reference ranges |
| `src/lib/data/` | Server data access (all tenant reads/writes under RLS) |
| `src/lib/actions/` | Server actions. Each one re-checks the session, the role and the plan |
| `src/lib/imports.ts` | CSV / JSON / XLSX parsing, column mapping and row validation for Industry imports |
| `src/lib/ai/` | Claude-based scope interpretation with evidence checks, plus a keyword fallback |
| `src/lib/providers/` | Interfaces for external pricing, labor, product and regional data providers |
| `src/app/(marketing)` | Public site |
| `src/app/app/` | Contractor app |
| `src/app/admin/` | Industry Data console (platform admins only) |
| `src/app/proposal/[token]` | Customer proposal page: options, typed-signature acceptance, questions, PDF |
| `supabase/migrations/` | Schema, RLS policies and functions |
| `src/seed/` | Starter catalog: 214 assemblies, 226 items, 16 labor roles and 12 templates, all DEMO-priced |

## Industry Data console (`/admin`)

The console is for platform admins only, and both the pages and RLS enforce this. It covers:

- **Data quality:** price coverage, stale prices, price dispersion and unit mismatches.
- **Assembly workflow:** DRAFT → IN REVIEW → VERIFIED → PUBLISHED → DEPRECATED, with versioning. Published versions stay live while a new draft is reviewed.
- **Reference data:** products with aliases, labor rates (history is kept), equipment, production rates, regions and sources (provenance).
- **Imports:** upload, map columns, validate and preview, then import. Uncertain rows go to the **Review Queue** to be approved, merged or rejected.
- **Missing Items:** ranked by how many companies asked for them.

## Invoices and the contributor network

- **Invoices (`/app/invoices`):** contractors upload supplier invoices, receipts, POs or quotes as PDF, photo or CSV.
  - CSV exports are parsed directly. PDFs and photos are read by Claude when `ANTHROPIC_API_KEY` is set; otherwise lines are typed in.
  - Each line is matched to a catalog item: first by this company's remembered vendor wording, then SKU, then exact name or alias, then a fuzzy suggestion.
  - The contractor confirms or skips every line. Line math and invoice totals are checked, and nothing is corrected silently.
  - Confirmed lines become the company's own price observations (source `INVOICE`, dated by the invoice). The price engine ranks these as **Company actual cost**, ahead of saved costs and all reference data.
- **Contributor network (`/admin/contributions`):** combines invoice prices from companies that opted in under Settings → Data & Privacy.
  - Each company counts once, using its own median price.
  - An item is shown, or can be published, only when at least 3 companies bought it in the last 12 months.
  - Publishing creates an Industry reference observation from the median. It stores company counts and quartiles, never company identities.
  - This builds Industry's proprietary price data.

## Accessibility

The target is WCAG 2.1 AA.
- `e2e/accessibility.spec.ts` runs axe-core against the public pages, the customer proposal page, the contractor app (including larger-text and high-contrast modes) and the admin console. Any violation fails the run.
- The app also includes:
  - a skip link and labeled page landmarks;
  - visible keyboard focus;
  - support for the device's reduced-motion setting;
  - optional display settings for text size, contrast, motion and link underlines (`components/a11y/display-settings.tsx`).
- The public statement and the accessibility contact are at `/accessibility`.
- Automated checks catch roughly a third to half of accessibility issues. Before launch, test the main flows with a screen reader: VoiceOver on iPhone and Mac, and NVDA on Windows.

## Going live

1. **Database:** create a Supabase project. Set `DATABASE_URL` (use the transaction pooler with `DATABASE_PREPARE=false`) and run `npm run db:migrate`.
2. **Catalog and first admin:** run `ADMIN_EMAIL=you@company.com ADMIN_PASSWORD=… npm run db:seed:production`. This loads the catalog and one Industry admin. It never creates the demo company or the demo logins, and `npm run db:seed` refuses to run with `NODE_ENV=production`.
3. **Hosting:** import the repo into Vercel and set the environment variables from `.env.example`. Required: `DATABASE_URL`, `SESSION_SECRET`, `PROPOSAL_LINK_SECRET`, `NEXT_PUBLIC_APP_URL`, plus the Supabase keys. Supabase Storage is required on Vercel because the server disk is temporary.
4. **Optional services:** Stripe (point its webhook at `/api/billing/webhook`), Resend, `ANTHROPIC_API_KEY`, `SENTRY_DSN`.
5. **Real wages:** download the BLS OEWS national, state and metro files from https://www.bls.gov/oes/tables.htm and import them (Admin → Labor, or `npm run data:bls`). Median wages plus employer FICA replace demo wages wherever BLS publishes them; companies still add their own workers' comp and benefits.
6. **Legal:** have counsel review `/terms` and `/privacy`, update `src/lib/legal.ts`, and set `reviewed: true`.

Security notes:
- Customer proposal links are signed with `PROPOSAL_LINK_SECRET`. The database stores only a nonce and a hash. Rotating the secret invalidates links already sent.
- Sign-in, sign-up, password reset and public proposal actions are rate-limited through Postgres, so limits hold across all server instances.
- Server and browser errors are logged as JSON and sent to Sentry when `SENTRY_DSN` is set. Cookies, headers, query strings and proposal tokens are never included.

## Data and licensing

The reference catalog is our own. It does not reproduce RSMeans, Xactimate or any other proprietary cost book. Only import data you are licensed to use, and record its license terms on the source.
