# Em Itabira

A community map of shops and services in Itabira, MG, Brazil — free, ad-free, no tracking.
PT-BR « Em Itabira — comércios e serviços de Itabira » · EN "Em Itabira — shops and services of Itabira"

> **Créditos:** o Em Itabira é uma adaptação do [Sabil](https://github.com/Mrczor/sabil) — um mapa comunitário de locais de oração, de Miraç Zor — licenciado sob AGPL-3.0. O código original foi mantido sob a mesma licença; veja [`LICENSE`](LICENSE). O repositório do Em Itabira será público, como exige a AGPL.

All requirements live in [`SPEC.md`](SPEC.md) (written for the original Sabil project — the Em Itabira adaptation is tracked in the project plan, not in SPEC.md yet). Working rules for contributors and AI agents: [`CLAUDE.md`](CLAUDE.md).

## Stack

Next.js (App Router, **static export**) · TypeScript strict · Tailwind CSS + shadcn/ui · next-intl (pt-BR/fr/tr/en, pt-BR default) · Supabase (PostgreSQL + PostGIS) · Vitest · Playwright. Hosted on Vercel (free plan).

## Requirements

- Node.js ≥ 24 (see `.nvmrc`)
- pnpm (`npm install -g pnpm`)
- Docker Desktop (running) — for the local Supabase stack (optional: the site builds and runs without it, but the map is empty without a database)

## Getting started

```bash
pnpm install
pnpm supabase start    # first run downloads Docker images; applies migrations + seed
cp .env.example .env.local
# paste the "Publishable" key printed by `pnpm supabase status` into .env.local
pnpm dev               # http://localhost:3000 → redirects to /pt-BR, /fr, /tr or /en
```

The seed (`supabase/seed.sql`) adds 108 **real** places in Itabira, from OpenStreetMap (Overpass, 2026-12-08) — nothing invented. Fields with no OSM data are empty.
Local Supabase Studio (database browser): http://127.0.0.1:54323
Local Mailpit (every sign-in email lands here, nothing is really sent): http://127.0.0.1:54324
Sign-in setup (email, Google): [`docs/AUTH.md`](docs/AUTH.md)
Moderation (making moderators, the panel): [`docs/MODERATION.md`](docs/MODERATION.md)
Going live (Supabase, Vercel, nightly build): [`docs/DEPLOY.md`](docs/DEPLOY.md) — still describes the old Cloudflare setup; see the project plan for the Vercel target.

After pulling new migrations, run `pnpm supabase db reset` (re-applies migrations + seed; local data is lost).
Run `pnpm supabase db reset` before `pnpm test:db`: the database tests expect the plain seed data, and e2e runs add test places.

Daily jobs (pg_cron, UTC): `sabil-recompute-trust-levels` (02:15) gives or removes the trusted level, `sabil-mark-stale-places` (02:30) re-checks place statuses.

## Commands

| Command                             | What it does                                                                                                 |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `pnpm dev`                          | Dev server                                                                                                   |
| `pnpm build`                        | Static export to `out/` (+ `out/_headers`: security headers)                                                 |
| `pnpm start`                        | Serves `out/` like the host would, `_headers` included (port 3000)                                           |
| `pnpm lint`                         | ESLint (also blocks hard-coded UI text in JSX)                                                               |
| `pnpm typecheck`                    | Generates route types, then `tsc --noEmit`                                                                   |
| `pnpm format` / `pnpm format:check` | Prettier                                                                                                     |
| `pnpm test`                         | Unit tests (Vitest)                                                                                          |
| `pnpm test:e2e`                     | End-to-end tests (Playwright, desktop + mobile), against the built static export (needs Supabase running)    |
| `pnpm test:db`                      | Database tests (pgTAP: RLS, RPCs)                                                                            |
| `pnpm supabase start`               | Local Supabase stack (needs Docker)                                                                          |
| `pnpm supabase db reset`            | Re-applies migrations + seed data                                                                            |
| `pnpm icons`                        | Regenerates map pin icons after changing the category → icon mapping                                         |
| `pnpm supabase stop`                | Stops the local stack                                                                                        |
| `pnpm import:osm`                   | Writes `osm-itabira.csv` from OpenStreetMap (`--city Ipoema --country BR` for others); upload it on `/admin` |

First-time Playwright setup: `pnpm exec playwright install chromium`.

Before every commit: `pnpm lint && pnpm typecheck && pnpm test`.

## Project layout

```
messages/{pt-BR,fr,tr,en}.json   all UI text (the four files must have identical keys — tested)
src/app/[locale]/          localized pages (statically generated per locale)
src/app/page.tsx           "/" — picks the language in the browser, then redirects
src/i18n/                  next-intl routing and request config
src/lib/                   shared logic (+ *.test.ts next to it)
src/lib/places/            place schema (zod), filters, opening hours, API calls
src/components/            map, list, card, filters, home screen
src/components/ui/         shadcn/ui components
supabase/migrations/       schema, RLS policies, RPCs (the only way to change the database)
supabase/seed.sql          108 real places in Itabira (OpenStreetMap)
supabase/tests/database/   pgTAP tests
scripts/serve-out.mjs      tiny static server for out/
scripts/copy-maplibre-worker.mjs  copies MapLibre's web worker to public/vendor/ (runs with dev/build)
tests/unit, tests/e2e      Vitest and Playwright tests
```

## How place pages work (static export)

- `/{locale}/place/{id}-{slug}` pages are **not** generated one by one (thousands of places would pass the host's file limit). The host serves `404.html` for them, which recognises the place URL and renders the page in the browser from Supabase. Shared links always work; places are found through the map, search and city pages.
- `/{locale}/city/{slug}` pages are built from the `city` field of places; `sitemap.xml` (static and city pages), `robots.txt`, hreflang links and `city-pages.json` (built city pages, read by place pages to link to their city) are generated at build time too.
- A GitHub Actions workflow (`.github/workflows/nightly-build.yml`) rebuilds the site every night at 03:00 São Paulo time through a Vercel deploy hook.

## Importing real places

1. `pnpm import:osm` fetches shops and services of one municipality (`pnpm import:osm:itabira`: Itabira, BR) from OpenStreetMap (Overpass API) and writes a CSV file. It never writes to the database. Places without a name are skipped.
2. Sign in as admin, open `/admin`, choose the file under "Bulk import (CSV)". The preview lists rows that will be skipped (already imported, possible duplicate within 50 m, errors).
3. Confirm. Imported places are `unverified`, have no author, and their card credits OpenStreetMap.

The field team can use the same screen with their own CSV (`name, category, lat, lng` required; see SPEC 14, Faz 8 notes).

## License

[AGPL-3.0](https://www.gnu.org/licenses/agpl-3.0.html). If you run a modified version for others, you must share its source code. Em Itabira is a modification of [Sabil](https://github.com/Mrczor/sabil) by Miraç Zor, also AGPL-3.0 — the original license file is kept unchanged in [`LICENSE`](LICENSE).

The place database is open data under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Part of it comes from OpenStreetMap (© OpenStreetMap contributors).

## Supabase free plan note

Free Supabase projects pause after 7 days without activity. To resume one: Supabase dashboard → your project → **Restore project**. The nightly build reads from Supabase, which keeps the project active.
