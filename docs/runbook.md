# Runbook

## SLOs

- API: 99.5% of requests succeed (non-5xx) per 30 days; p95 under 500 ms including uploads.
- Extraction: 95% of receipts finished within 60 s of upload.
- Alerts (deploy/terraform/monitoring.tf): API 5xx, Redis memory over 80%, Postgres CPU over 80%, more than 5 dead extractions in 15 minutes.

## Where to look

| What              | Where                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------- |
| Request errors    | Log Analytics `ContainerAppConsoleLogs_CL`, JSON lines with `requestId` (the app gets it in every problem response) |
| Metrics           | `GET /metrics` (bearer `METRICS_TOKEN`): HTTP latency, extraction time and outcome, model tokens                    |
| Queue             | Redis keys `bull:extract:*` and `bull:extract-dlq:*`; worker replicas follow the wait list (KEDA)                   |
| Crashes on phones | Sentry project, filtered by update id and channel                                                                   |

## Common cases

**Receipts stuck in "Reading..."**

1. Worker replicas running? KEDA starts one when `bull:extract:wait` has jobs.
2. Worker logs `extract.failed` with `final: false`: the model is rate limiting or down; jobs retry with backoff up to about 20 minutes.
3. Lower `EXTRACTION_RATE_PER_MINUTE` if the model returns 429 often.

**Dead extractions alert**

1. Read `err` on `extract.failed` with `final: true`.
2. Fix the cause (key, model name, schema), deploy, then `npx tsx apps/api/scripts/replay-dlq.ts`. Refunded scans are charged again only through a new upload, never by the replay.

**Users report wrong totals**
Receipts that do not add up are already marked `needs_review`. For systematic errors, add the photos to `evals/receipts`, run `scripts/eval-extraction.ts`, change the prompt or effort, and compare before deploying.

**Subscription not applied**
Check `webhook_events` for the RevenueCat event id. Missing: check the webhook URL and the `Authorization` secret in RevenueCat. Present but plan still free: the app user id in RevenueCat must equal the API user id.

## Deploy

1. CI green (types, lint, contract diff, tests on Postgres and Valkey, image scan).
2. `docker build -f apps/api/Dockerfile .`, push to the registry with a version tag.
3. `az containerapp job start` for the migration job (`terraform output migrate_command`). Migrations are additive first, destructive one release later.
4. `terraform apply -var image_tag=...`: a new revision of api and worker; the worker finishes running jobs on SIGTERM.
5. App JS changes: `eas update --channel production`. Native changes need a new EAS build and store review.

## Restore

Postgres point-in-time restore (14 days) to a new server, update the `database-url` secret, restart the apps. Blob soft delete keeps photos for 14 days.
