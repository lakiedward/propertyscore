---
paths:
  - 'supabase/**'
  - 'worker/**'
  - 'src/features/*/api/**'
  - 'netlify.toml'
  - '.github/**'
---

# Architecture: where each part of a feature runs

Every feature is built on what the project already runs. Before a proposal or plan names a table, an RPC, an Edge Function, a worker command or a new service, it inventories what is integrated, weighs the options for each behaviour and picks the one that fits best. Something new is proposed only when nothing integrated fits well, and the user decides.

## 1. What is integrated

The table is a starting point, not the truth. Confirm it before relying on it: the Tech stack and Implementation status in `CLAUDE.md`, `netlify.toml`, `supabase/migrations/` (extensions, `private` functions), `supabase/functions/`, the commands in `worker/src/cli.ts`, `.claude/rules/worker.md` (Railway services) and `.github/workflows/`. Update this table when a piece lands or goes away.

| Piece | Runs | Used today for | Fits | Does not fit |
| --- | --- | --- | --- | --- |
| Postgres (Supabase) with PostGIS and `unaccent` | Supabase | every table, RLS, the scoring grid, zone scores, report freezing (`private.*`), the transit network each snapshot routed on (`private.transit_routing_bundles`) | data, rules, state transitions, geographic queries, search | long loops, user and document files (Storage), calls to other services |
| RPC (Postgres functions) | Supabase | share links, snapshot lifecycle, SmartCheck orders (`create_online_report`, the `smartcheck_unlimited_accounts` flag set by admins), report claim/begin/complete/fail | business rules, multi-table and atomic writes, anything the browser must not bypass | work over seconds, side effects outside the database |
| Supabase Auth | Supabase | email and password, Google OAuth (PKCE, `/auth/callback`), password reset, the custom access token hook (`user_roles` claim), bilingual email templates | identity, sessions, auth emails, roles in the token | role assignment itself (rows in `user_roles`, never `user_metadata`) |
| Supabase Storage | Supabase | `listing-photos` bucket, `source-extracts` (worker sources), `online-report-pdfs` (SmartCheck report PDFs, owner reads through a signed URL) | files with RLS, signed URLs | image transformation (paid feature, not used) |
| Edge Functions | Supabase | `shared-report-pdf` (a short signed download URL for a report's PDF: for a visitor with a share link, checked with `shared_report_pdf`, and, in the language asked for, for that visitor or the owner through `request_online_report_pdf_variant`; `verify_jwt = false` because the visitor has no account and the share token is the credential, while the function itself checks the owner's token) | short calls with a secret, webhooks, secret-key work finishing in seconds | rendering, binaries, heavy loops, waiting for other jobs |
| `pg_cron` | Supabase | not enabled yet | small periodic SQL: expiries, timeouts, enqueueing | the work itself when it is heavy |
| Worker `@propertyscore/worker` | Railway, one service per long-running role from `worker/Dockerfile` | `build-snapshot`, `generate-report`, `serve-reports` (the SmartCheck report queue, PDF into Storage), `create-report`, `render-report-pdf` (headless Chromium through `playwright-core`), `refresh-report-pdf` (manual replacement of one stored PDF from the frozen result), `import-market-listings`, `import-city-averages`, `import-market-statistics`, `import-health-sources`; Node 24, postgres.js, osmium, GDAL, `catdoc` (`xls2csv`) and `poppler-utils` (`pdftotext`) for the CAS lists, Python r5py on Java 21 | long, CPU- or memory-heavy jobs, system binaries, imports, document rendering, retries | anything a user waits on synchronously, rules that belong in an RPC |
| Valhalla | Railway, its own service | walking times for the scores | routing on the OSM network | anything else |
| Frontend SPA | Netlify, static with SPA fallback and security headers | every screen | UI, UX checks | secrets, authorization, server code (no Netlify Functions) |
| MapLibre with OpenFreeMap tiles | browser, and the worker's headless Chromium for documents | listings map, report map, the maps in the report PDF | maps without a key | map rendering outside a browser |
| Photon (komoot, OpenStreetMap geocoder) | Romania index on Railway, queried from the browser through `VITE_PHOTON_URL` (CSP `connect-src`), no key | the `/check` address search and the reverse lookup when the pin moves (`src/lib/geocoding/photon.api.ts`): typing debounced 350 ms, at least 3 characters, results limited to Romania's bounding box, repeated places dropped; the idle index leaves the service's memory and takes about 7 s to read back, so opening an address step sends one warm-up search and a lookup that times out is sent once more | address suggestions and pin-to-address in the browser | bulk or server geocoding (the worker has its own offline geocoder), anything that needs a guaranteed service level |
| Sentry | browser | errors and monitoring | errors | logs with personal data |
| Cloudflare Turnstile | browser widget + Supabase Auth check | CAPTCHA on sign-up, sign-in, password reset and resend (switched off for now: no site key, `[auth.captcha] enabled = false`) | stopping scripted sign-ups and email floods | anything that is not an auth form |
| GitHub Actions | GitHub | CI, `deploy.yml` | checks; on a tag, migrations and then the Netlify site | jobs the product runs |

## 2. How to choose

For each behaviour of the feature (a read, a write, a rule, a scheduled task, a document, a call to a provider):

1. **List the candidates** among the integrated pieces, and the existing code each would reuse (a `private` function, a worker helper, a query factory, a report section).
2. **Weigh them** against:
   - **Security:** a rule that protects data runs in the database (RLS or an RPC), whatever else also checks it.
   - **Who waits:** a user waiting for the answer needs seconds or less; anything longer is handed off and followed through a status.
   - **Duration and resources:** time, CPU, memory, file size, number of rows.
   - **Runtime needs:** a system binary, Chromium, Python or Java, large datasets on disk.
   - **Data locality:** heavy reads stay next to Postgres (SQL or the worker), not in the browser.
   - **Secrets:** only in Edge Functions, the worker's Railway variables or CI secrets.
   - **Reuse and consistency:** extending an integrated piece the way it is already used beats a new pattern.
   - **Operations and cost:** each new service is one more thing to deploy, monitor, pay for and keep running locally.
   - **Local development and tests:** it runs against the local Supabase stack and in CI.
3. **Prefer, in this order:** an integrated piece used as it is; an integrated piece extended (a new table, RPC, worker command, worker Railway service from the same Dockerfile, package in the worker image); a new provider or service, only when the integrated options clearly fit worse, with the reason.
4. **Record the choice** in the proposal or plan: the options considered, the one chosen and why.

## 3. Default placement

These defaults come out of §2 for the common cases; follow them unless the weighing says otherwise, and say why when it does.

| Work | Runs in | Examples |
| --- | --- | --- |
| Reads and writes a user may do, guarded by RLS | table through `features/*/api` | own listings, favourites |
| Business rules, state transitions, multi-table or atomic writes | RPC | `submit_inspection`, `publish_book`, `create_report_share_link` |
| Small periodic SQL: expiries, timeouts, reminders that only enqueue | `pg_cron` | expire invitations, release held slots |
| Short request/response work that needs a secret, a webhook, or the secret key | Edge Function | `create-checkout`, `payment-webhook`, `geocode-address`, `signed-download` |
| Long or heavy work: rendering documents with images, imports, system binaries, Python or Java, large files, retries | a command of the existing worker | PDFs of books, online reports and consent documents, the snapshot builder, data imports |
| A different response-time profile from the worker's other jobs (seconds after a payment versus a monthly batch) | a separate Railway service from the same `worker/Dockerfile` | PDF rendering beside the snapshot builder |
| A long-running server with its own API that the worker calls | its own Railway service, never inside the worker image | Valhalla |

- Work leaves Edge Functions as soon as it can approach their wall-clock, CPU or memory limits (check the current Supabase docs), needs Chromium or another binary, renders documents with images, processes files larger than a few megabytes or loops over many rows, or must be retried without the caller waiting.
- New heavy jobs go into the existing `worker/` package as commands, following `.claude/rules/worker.md`; never a second worker codebase.
- **Hand-off:** the RPC that accepts the request records it in the same transaction (a status such as `generating`, or a job row); the worker picks it up with `DATABASE_URL`, does the work and writes the result through a `private` function that checks the transition; the frontend follows the status through its query. An Edge Function never waits for a worker job. The pickup mechanism, decided by the SmartCheck order and reused by later jobs: the RPC inserts the row in a `queued` status and sends `pg_notify` on a channel named after it (`online_report_queued`); the worker listens on that channel and also polls, and takes one row at a time with a `private` claim function (`private.claim_next_online_report`) that selects with `for update skip locked`, records the attempt and a 15-minute lease (`claim_expires_at`, renewed by the worker with `private.extend_online_report_claim` while it works), takes a row back when its lease has passed and it made no progress for 15 minutes, and marks it failed after three attempts.

## 4. New technology

- Anything outside the §1 table (a hosted service, a provider, a runtime, a system binary, a library) is a decision with the alternatives (including the integrated ones), cost, where its secrets live, how it runs locally and in CI, and what happens when it is down. The user approves it; it is then recorded in the `CLAUDE.md` Tech stack and in §1.
- When `IMPLEMENTATION_PLAN.md` places work where this file does not (for example the Edge Function `generate-inspection-book`, which §3 places in the worker), this file wins: build it where §3 says and list the difference as a plan update.
