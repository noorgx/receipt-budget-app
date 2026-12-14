import { UnrecoverableError, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import type { ReceiptService } from '../app/receipts';
import type { Logger } from '../log';
import { extractionDuration, extractionOutcome, tokensUsed } from '../metrics';
import { type ImageStore, PermanentError, type ReceiptExtractor } from '../ports';
import { backoffMs, EXTRACT_QUEUE, type ExtractJob, type makeQueues } from './queue';

export type WorkerDeps = {
  connection: Redis;
  receipts: ReceiptService;
  images: ImageStore;
  extractor: ReceiptExtractor;
  queues: ReturnType<typeof makeQueues>;
  log: Logger;
  concurrency: number;
  ratePerMinute: number;
};

/**
 * Concurrency and a rate limit protect the model's rate limit (bulkhead).
 * Retryable errors back off with jitter; permanent ones fail at once.
 * After the last attempt the job goes to the DLQ and the user's scan is refunded.
 */
export const startWorker = (d: WorkerDeps) => {
  const worker = new Worker<ExtractJob>(
    EXTRACT_QUEUE,
    async (job) => {
      const claim = await d.receipts.markProcessing(job.data.receiptId);
      if (!claim) return 'skipped'; // already finished (duplicate delivery)
      const image = await d.images.get(claim.imageKey);
      const stop = extractionDuration.startTimer();
      try {
        const result = await d.extractor.extract(image, claim.media, new Date().toISOString().slice(0, 10));
        await d.receipts.complete(job.data.receiptId, result);
        tokensUsed.inc({ kind: 'input' }, result.inputTokens);
        tokensUsed.inc({ kind: 'output' }, result.outputTokens);
        extractionOutcome.inc({ outcome: result.kind });
        return result.kind;
      } catch (err) {
        if (err instanceof PermanentError) {
          extractionOutcome.inc({ outcome: 'permanent_error' });
          throw new UnrecoverableError(err.message);
        }
        extractionOutcome.inc({ outcome: 'retry' });
        throw err;
      } finally {
        stop();
      }
    },
    {
      connection: d.connection,
      concurrency: d.concurrency,
      limiter: { max: d.ratePerMinute, duration: 60_000 },
      settings: { backoffStrategy: (attempts: number) => backoffMs(attempts) },
    },
  );

  worker.on('failed', async (job, err) => {
    if (!job) return;
    const final = err instanceof UnrecoverableError || job.attemptsMade >= (job.opts.attempts ?? 1);
    d.log.warn({ receiptId: job.data.receiptId, attempt: job.attemptsMade, final, err: err.message }, 'extract.failed');
    if (!final) return;
    await d.receipts.failAndRefund(job.data.receiptId, err.message);
    await d.queues.dlq.add('dead', { ...job.data, reason: err.message, failedAt: new Date().toISOString() }, { jobId: job.data.receiptId });
  });

  return worker;
};
