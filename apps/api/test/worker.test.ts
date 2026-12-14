import type { ExtractedReceipt } from '@receipts/core';
import { QueueEvents } from 'bullmq';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type ExtractionResult, PermanentError, type ReceiptExtractor, RetryableError } from '../src/ports';
import { EXTRACT_QUEUE } from '../src/queue/queue';
import { startWorker } from '../src/queue/worker';
import { photo, startHarness } from './harness';

/** Scripted extractor: behaviour per call, so retries and failures are exact. */
class Scripted implements ReceiptExtractor {
  calls = 0;
  constructor(private readonly script: ((n: number) => ExtractionResult | Error)[]) {}
  async extract(): Promise<ExtractionResult> {
    const step = this.script[Math.min(this.calls, this.script.length - 1)]!;
    this.calls++;
    const out = step(this.calls);
    if (out instanceof Error) throw out;
    return out;
  }
}

const good = (total: number): ExtractionResult => {
  const receipt: ExtractedReceipt = {
    merchant: 'Market',
    purchasedOn: '2026-12-01',
    currency: 'EUR',
    taxMinor: 0,
    totalMinor: total,
    lines: [{ name: 'Apples', quantity: 1, unitPriceMinor: 300, totalMinor: 300, category: 'groceries' }],
  };
  return { kind: 'receipt', receipt, model: 'test', inputTokens: 1500, outputTokens: 200 };
};

let h: Awaited<ReturnType<typeof startHarness>>;
let events: QueueEvents;
const scripted = new Scripted([]);
beforeAll(async () => {
  h = await startHarness(scripted);
  events = new QueueEvents(EXTRACT_QUEUE, { connection: h.c.redis.duplicate() });
  await events.waitUntilReady();
});
afterAll(async () => {
  await events?.close();
  await h?.stop();
});

const run = async (script: Scripted['script'], seed: number) => {
  (scripted as unknown as { script: Scripted['script'] }).script = script;
  scripted.calls = 0;
  const { token, userId } = await h.register();
  const up = (await (await h.upload(token, photo(seed))).json()) as { id: string };
  const worker = startWorker({
    connection: h.c.redis.duplicate(),
    receipts: h.c.receipts,
    images: h.images,
    extractor: scripted,
    queues: h.c.queues,
    log: h.c.log,
    concurrency: 1,
    ratePerMinute: 1000,
  });
  return { token, userId, id: up.id, worker };
};

const waitFor = async (fn: () => Promise<boolean>, ms = 60_000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('timed out');
};

describe('extraction worker', () => {
  it('stores the extraction and marks a consistent receipt done', async () => {
    const { token, id, worker } = await run([() => good(300)], 1);
    await waitFor(async () => {
      const r = await h.app.request(`/v1/receipts/${id}`, { headers: { authorization: `Bearer ${token}` } });
      return ((await r.json()) as { status: string }).status === 'done';
    });
    const r = (await (await h.app.request(`/v1/receipts/${id}`, { headers: { authorization: `Bearer ${token}` } })).json()) as {
      totalMinor: number;
      lines: unknown[];
    };
    expect(r.totalMinor).toBe(300);
    expect(r.lines).toHaveLength(1);
    await worker.close();
  });

  it('flags totals that do not add up for review', async () => {
    const { token, id, worker } = await run([() => good(999)], 2);
    await waitFor(
      async () =>
        (
          (await (await h.app.request(`/v1/receipts/${id}`, { headers: { authorization: `Bearer ${token}` } })).json()) as {
            status: string;
          }
        ).status === 'needs_review',
    );
    await worker.close();
  });

  it('retries transient failures, then succeeds', async () => {
    const { token, id, worker } = await run([() => new RetryableError('429'), () => good(300)], 3);
    await waitFor(
      async () =>
        (
          (await (await h.app.request(`/v1/receipts/${id}`, { headers: { authorization: `Bearer ${token}` } })).json()) as {
            status: string;
          }
        ).status === 'done',
      30_000,
    );
    expect(scripted.calls).toBe(2);
    await worker.close();
  });

  it('fails at once on a permanent error, refunds the scan and parks the job in the DLQ', async () => {
    const { token, id, worker } = await run([() => new PermanentError('bad request')], 4);
    await waitFor(
      async () =>
        (
          (await (await h.app.request(`/v1/receipts/${id}`, { headers: { authorization: `Bearer ${token}` } })).json()) as {
            status: string;
          }
        ).status === 'failed',
    );
    expect(scripted.calls).toBe(1);
    const me = (await (await h.app.request('/v1/me', { headers: { authorization: `Bearer ${token}` } })).json()) as { scansUsed: number };
    expect(me.scansUsed).toBe(0);
    await waitFor(async () => (await h.c.queues.dlq.getJob(id)) !== undefined);
    await worker.close();
  });

  it('marks a photo that is not a receipt as failed without retrying', async () => {
    const { token, id, worker } = await run([() => ({ kind: 'not_a_receipt', model: 't', inputTokens: 1, outputTokens: 1 })], 5);
    await waitFor(
      async () =>
        (
          (await (await h.app.request(`/v1/receipts/${id}`, { headers: { authorization: `Bearer ${token}` } })).json()) as {
            failureReason: string;
          }
        ).failureReason === 'not_a_receipt',
    );
    await worker.close();
  });
});
