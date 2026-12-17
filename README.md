# Receipt Budget: phone app that reads receipts and tracks monthly budgets

Showcase project with demo data. Photograph a receipt, Claude reads it, spending shows up against monthly budgets. Works offline.

- **App** (Expo SDK 58, React Native): camera or gallery scan, month overview with category chart and budget pace, receipt review, budgets, paywall, OTA updates.
- **Extraction:** Claude vision with structured output (zod schema); amounts as printed, converted to cents in code; totals checked, mismatches flagged for review.
- **Offline-first:** SQLite cache, photo upload queue with backoff, last-write-wins sync with clock clamping.
- **Plans:** free 10 scans a month, Pro 300 via RevenueCat (webhook sets the plan on the server).
- **Backend:** Node 24 API (Hono, OpenAPI 3.1) + BullMQ worker; PostgreSQL 17, Valkey; Azure Container Apps with Terraform.

![Month overview: total, category ring, budget pace (Groceries on pace to overshoot)](docs/screenshots/01-overview.png)

## Results

Local Docker stack on one laptop (1 API, 1 worker with 16 slots, fake extractor with 300 ms delay so no tokens are spent), k6, 60 s. Showcase numbers, not production.

| Scenario | Rate | p50 | p95 | Errors |
|---|---|---|---|---|
| Upload a 300 KB photo (`POST /v1/receipts`) | 20 /s | 8.6 ms | **20.0 ms** | 0 of 1,201 |
| Photo to extracted receipt, seen by polling | 20 /s | 515 ms | **536 ms** | 0 |
| Sync push (`POST /v1/sync`) | 100 /s | 4.3 ms | **7.9 ms** | 0 |
| Sync pull (`GET /v1/sync`) | 100 /s | 2.4 ms | **4.4 ms** | 0 |

With Claude the extraction time is the model's (seconds per receipt); the worker limiter, not the API, sets throughput.

Tests: 9 core (property test for the merge), 24 API on real Postgres 17 and Valkey 8 (Testcontainers: quota, dedupe races, sync conflicts, webhook redelivery, worker retries, DLQ, Claude request shape with a stubbed fetch), 12 app (sync engine, upload queue, overview, screen render).

## What testing found

Not kept as a findings log. Covered by tests: dedupe races (8 parallel uploads charge 1), sync conflicts, webhook redelivery, worker retries and DLQ.

## How it works

| Concern | How |
|---|---|
| Double charge | unique (user, SHA-256 of photo): a retry or double tap returns the first receipt, no second scan; 8 parallel uploads charge 1 (test) |
| Quota | one conditional upsert: `scans + 1 WHERE scans < limit`, else 402 |
| Slow model | upload returns 202 at once; worker extracts; app polls 3 s to 15 s |
| Model limits | worker concurrency + per-minute limiter; KEDA scales on queue length |
| Failures | retryable (429, 5xx, timeout): 6 tries, jittered backoff 5 s to 10 min; permanent (400, refusal, bad JSON): fail at once; last try: refund + DLQ + replay script |
| Wrong numbers | `reviewReasons`: lines vs total (tax on top or included), line math, future date, no lines |
| Offline | screens read SQLite only; edits queue as pending; photos wait on the device |
| Conflicts | last write wins per row, ties on device id then content; server clamps clocks over 5 min ahead |
| Contracts | zod schemas shared by app and API; `contracts/openapi.json` exported and diffed in CI |
| Errors | RFC 9457 problem details with `requestId` |
| Security | anonymous account per installation (JWT), rate limits in Redis, Key Vault references, managed identity, Postgres private, storage and Key Vault deny by default |

Contracts: `contracts/openapi.json`, `packages/contracts`. Operations: `docs/runbook.md`.

## Screenshots

The Expo app rendered for web (react-native-web) at phone size, against the local backend with the fake extractor (no tokens spent). Receipts were added through the Scan screen; the same photo sent twice was charged once.

<!-- gallery:screenshots:start -->
7 screenshots from local runs (showcase, not client data).

<table>
<tr><td width="50%" valign="top"><a href="docs/screenshots/01-overview.png"><img src="docs/screenshots/01-overview.png" alt="Month overview: total, category ring, budget pace (Groceries on pace to overshoot)"></a><br><sub>Month overview: total, category ring, budget pace (Groceries on pace to overshoot)</sub></td><td width="50%" valign="top"><a href="docs/screenshots/02-scan.png"><img src="docs/screenshots/02-scan.png" alt="Scan with the monthly quota"></a><br><sub>Scan with the monthly quota</sub></td></tr>
<tr><td width="50%" valign="top"><a href="docs/screenshots/03-receipts.png"><img src="docs/screenshots/03-receipts.png" alt="Receipts list"></a><br><sub>Receipts list</sub></td><td width="50%" valign="top"><a href="docs/screenshots/04-budgets.png"><img src="docs/screenshots/04-budgets.png" alt="Monthly budgets per category"></a><br><sub>Monthly budgets per category</sub></td></tr>
<tr><td width="50%" valign="top"><a href="docs/screenshots/05-receipt-review.png"><img src="docs/screenshots/05-receipt-review.png" alt="Receipt review: extracted lines, category per line"></a><br><sub>Receipt review: extracted lines, category per line</sub></td><td width="50%" valign="top"><a href="docs/screenshots/06-category-picker.png"><img src="docs/screenshots/06-category-picker.png" alt="Tap to change category (saved offline first, synced)"></a><br><sub>Tap to change category (saved offline first, synced)</sub></td></tr>
<tr><td width="50%" valign="top"><a href="docs/screenshots/07-settings.png"><img src="docs/screenshots/07-settings.png" alt="Settings: plan, quota, offline upload queue, OTA channel"></a><br><sub>Settings: plan, quota, offline upload queue, OTA channel</sub></td></tr>
</table>
<!-- gallery:screenshots:end -->

## Architecture

Diagrams are also in draw.io and SVG in `docs/diagrams`.

<!-- gallery:architecture:start -->
Nine draw.io diagrams; source in `docs/diagrams/architecture.drawio`. Click for full size.

<table>
<tr><td width="33%" valign="top"><a href="docs/diagrams/1-context.png"><img src="docs/diagrams/1-context.png" alt="1. System context"></a><br><sub>1. System context</sub></td><td width="33%" valign="top"><a href="docs/diagrams/2-containers.png"><img src="docs/diagrams/2-containers.png" alt="2. Containers"></a><br><sub>2. Containers</sub></td><td width="33%" valign="top"><a href="docs/diagrams/3-deployment.png"><img src="docs/diagrams/3-deployment.png" alt="3. Deployment (Azure)"></a><br><sub>3. Deployment (Azure)</sub></td></tr>
<tr><td width="33%" valign="top"><a href="docs/diagrams/4-data-flow.png"><img src="docs/diagrams/4-data-flow.png" alt="4. Data flow"></a><br><sub>4. Data flow</sub></td><td width="33%" valign="top"><a href="docs/diagrams/5-sequence.png"><img src="docs/diagrams/5-sequence.png" alt="5. Sequence"></a><br><sub>5. Sequence</sub></td><td width="33%" valign="top"><a href="docs/diagrams/6-use-cases.png"><img src="docs/diagrams/6-use-cases.png" alt="6. Use cases"></a><br><sub>6. Use cases</sub></td></tr>
<tr><td width="33%" valign="top"><a href="docs/diagrams/7-modules.png"><img src="docs/diagrams/7-modules.png" alt="7. Modules"></a><br><sub>7. Modules</sub></td><td width="33%" valign="top"><a href="docs/diagrams/8-data-model.png"><img src="docs/diagrams/8-data-model.png" alt="8. ERD"></a><br><sub>8. ERD</sub></td><td width="33%" valign="top"><a href="docs/diagrams/9-state-machines.png"><img src="docs/diagrams/9-state-machines.png" alt="9. State machines"></a><br><sub>9. State machines</sub></td></tr>
</table>
<!-- gallery:architecture:end -->

## Run it

```bash
npm ci
docker compose up -d --build          # API on :3000, worker, Postgres, Valkey (fake extractor)
EXTRACTOR=claude ANTHROPIC_API_KEY=... docker compose up -d   # real extraction
cd apps/mobile && npx expo start      # Expo Go / dev build; EXPO_PUBLIC_API_URL to point at the API
```

- Tests: `npm test` (Docker needed for the API tests)
- Lint, types, contract: `npx biome ci . && npm run typecheck && npx tsx apps/api/scripts/export-openapi.ts`
- Load test: `UPLOADS_PER_MINUTE=100000 EXTRACTION_CONCURRENCY=16 EXTRACTION_RATE_PER_MINUTE=100000 docker compose up -d`, then `k6 run loadtest/k6.js`
- Extraction eval (spends tokens): `evals/receipts/README.md`

## Cloud version

`deploy/terraform` (Azure West Europe): Container Apps (api, worker with KEDA, migration job) in a VNet; PostgreSQL 17 Flexible (private, zone-redundant HA); Azure Cache for Redis; Storage; Key Vault; Container Registry; Log Analytics, Application Insights, alerts. App builds and OTA updates through EAS (`apps/mobile/eas.json`, `.github/workflows/eas-update.yml`). Steps: `docs/runbook.md`.

Cost estimate (my numbers from Azure list prices, not a quote): about 450 USD a month with HA, about 170 without; model tokens on top. Details in ADR 6.

## Decisions

<!-- gallery:decisions:start -->
- [1. One repo: Expo app, API, shared core and contracts](docs/adr/0001-monorepo-and-shared-contracts.md)
- [2. Receipt extraction with Claude vision and structured outputs](docs/adr/0002-claude-extraction.md)
- [3. Upload, quota and extraction: queue, idempotency, refunds](docs/adr/0003-queue-quota-idempotency.md)
- [4. Offline-first phone: SQLite cache, upload queue, last-write-wins sync](docs/adr/0004-offline-first-sync.md)
- [5. RevenueCat for subscriptions, EAS Update for OTA, Sentry for crashes](docs/adr/0005-subscriptions-ota-telemetry.md)
- [6. Azure Container Apps, PostgreSQL Flexible Server, Azure Cache for Redis](docs/adr/0006-azure-hosting.md)
- [7. Versions chosen](docs/adr/0007-framework-versions.md)
<!-- gallery:decisions:end -->

## Limits

- Camera capture and the RevenueCat paywall run only in a native build (owner todo: EAS build, RevenueCat and store accounts).
- Screenshots use the fake extractor; load numbers are from one laptop and are showcase numbers, not production.
