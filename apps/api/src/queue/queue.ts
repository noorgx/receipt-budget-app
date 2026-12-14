import { Queue } from 'bullmq';
import type { Redis } from 'ioredis';

export const EXTRACT_QUEUE = 'extract';
export const DLQ = 'extract-dlq';

export type ExtractJob = { receiptId: string };

/** Exponential backoff with equal jitter, 5 s base, 10 min cap. */
export const backoffMs = (attempt: number, base = 5_000, cap = 600_000, random = Math.random): number => {
  const window = Math.min(cap, base * 2 ** Math.max(0, attempt - 1));
  return Math.floor(window / 2 + random() * (window / 2));
};

export const makeQueues = (connection: Redis) => ({
  extract: new Queue<ExtractJob>(EXTRACT_QUEUE, {
    connection,
    defaultJobOptions: {
      attempts: 6,
      backoff: { type: 'custom' }, // uses the worker's backoffStrategy (equal jitter)
      removeOnComplete: { age: 24 * 3600, count: 10_000 },
      removeOnFail: { age: 7 * 24 * 3600 },
    },
  }),
  dlq: new Queue<ExtractJob & { reason: string; failedAt: string }>(DLQ, { connection }),
});
