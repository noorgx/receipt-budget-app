# 6. Azure Container Apps, PostgreSQL Flexible Server, Azure Cache for Redis

Date: 2026-12-14. Status: accepted.

## Decision

- **Container Apps** (one image, two apps): `api` with HTTPS ingress and HTTP-concurrency scaling (1 to 10), `worker` without ingress scaled by KEDA on the BullMQ wait list (0 to 5), and a manual migration job. Zone-redundant environment in a VNet subnet.
- **PostgreSQL 17 Flexible Server** in a delegated subnet with a private DNS zone, no public access, zone-redundant HA, TLS required, 14-day backups.
- **Azure Cache for Redis** Standard C1, TLS only, `noeviction` (a full cache must refuse new jobs, not drop queued ones), firewall limited to the environment's outbound IP.
- **Storage** for photos: ZRS, no shared keys (managed identity only), deny by default with the apps subnet allowed by service endpoint, cool after 30 days, delete after 400.
- **Key Vault** (RBAC, purge protection, deny by default): database URL, Redis URL, JWT secret, Anthropic key, RevenueCat secret. Container Apps read them through Key Vault references with a user-assigned identity, which also pulls images (AcrPull) and writes blobs.
- **Monitoring:** Log Analytics + Application Insights; alerts on API 5xx, Redis memory, Postgres CPU and dead extractions.
- Terraform `azurerm` 5.x, validated and scanned (Trivy config) in CI.

## Options not taken

AKS: more to run than two services need. App Service: no scale to zero for the worker, no KEDA queue scaling. Supabase or Firebase: fine for the data, but the worker, queue and model call still need a container host.

## Cost (my estimate from Azure list prices, West Europe, not a quote)

About 450 USD a month with these defaults: Postgres D2ds_v5 with zone-redundant HA about 290, Redis Standard C1 about 100, Container Apps (1 API replica always on, worker on demand) about 40, plus registry, storage, Key Vault and logs about 20. Without HA and with Redis Basic, about 170. Model cost comes on top and depends on scans; `scripts/eval-extraction.ts` prints tokens per receipt to price it.
