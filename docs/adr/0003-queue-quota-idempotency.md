# 3. Upload, quota and extraction: queue, idempotency, refunds

Date: 2026-12-14. Status: accepted.

## Decision

- **Upload is idempotent by content:** unique (user, SHA-256 of the image). A retry after a lost response, or a double tap, returns the first receipt and charges nothing. Parallel uploads of the same photo: the loser undoes its charge inside the transaction (test: 8 parallel uploads, 1 scan).
- **Quota is atomic:** `INSERT ... ON CONFLICT DO UPDATE SET scans = scans + 1 WHERE scans < limit RETURNING`. No row back means 402. No read-then-write race.
- **BullMQ on Valkey** for extraction, `jobId = receipt id` (a second enqueue is ignored). Worker concurrency and a per-minute limiter keep the model's rate limit (bulkhead); KEDA scales workers on queue length.
- **Retries:** custom backoff, equal jitter, 5 s doubling to 10 min, 6 tries. Permanent errors throw `UnrecoverableError`.
- **DLQ:** after the last try the receipt is marked failed, the scan is refunded (our fault, not the user's) and the job is copied to `extract-dlq`. `scripts/replay-dlq.ts` re-queues after a fix.
- **Exactly-once effect:** the worker claims a receipt only while it is queued or processing, so a duplicate delivery of a finished job is skipped.

## Options not taken

Calling the model inside the upload request: phones on bad networks would wait 5 to 20 s and retry, doubling cost. Azure Service Bus: fine, but Redis is already needed for rate limits and BullMQ gives retries, limiter and dashboards in one library.
