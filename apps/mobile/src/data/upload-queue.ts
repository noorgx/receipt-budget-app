import { type Api, ApiError } from './api';
import type { LocalStore, PendingUpload } from './types';

export type FileReader = (uri: string) => Promise<Blob | { uri: string; name: string; type: string }>;

/** Exponential backoff with equal jitter: 2 s, 4 s, ... capped at 5 min. */
export const nextDelayMs = (attempts: number, random = Math.random): number => {
  const window = Math.min(300_000, 2_000 * 2 ** attempts);
  return Math.floor(window / 2 + random() * (window / 2));
};

export type DrainResult = { uploaded: number; failed: number; waiting: number; quotaExceeded: boolean };

/**
 * Photos are saved on the device first, then uploaded when there is a network.
 * A retry sends the same bytes, and the server dedupes by image hash, so a retry
 * after a lost response never charges a second scan.
 */
export class UploadQueue {
  private draining: Promise<DrainResult> | null = null;

  constructor(
    private readonly store: LocalStore,
    private readonly api: Api,
    private readonly readFile: FileReader,
    private readonly now: () => number = Date.now,
  ) {}

  async enqueue(fileUri: string, localId: string): Promise<PendingUpload> {
    const u: PendingUpload = {
      localId,
      fileUri,
      media: 'image/jpeg',
      createdAt: this.now(),
      attempts: 0,
      nextAttemptAt: 0,
      lastError: null,
      receiptId: null,
    };
    await this.store.putUpload(u);
    return u;
  }

  drain(): Promise<DrainResult> {
    this.draining ??= this.run().finally(() => {
      this.draining = null;
    });
    return this.draining;
  }

  private async run(): Promise<DrainResult> {
    const out: DrainResult = { uploaded: 0, failed: 0, waiting: 0, quotaExceeded: false };
    for (const u of await this.store.listUploads()) {
      if (u.nextAttemptAt > this.now()) {
        out.waiting++;
        continue;
      }
      try {
        const form = new FormData();
        form.append('image', (await this.readFile(u.fileUri)) as Blob, 'receipt.jpg');
        const res = await this.api.uploadReceipt(form);
        await this.store.removeUpload(u.localId);
        await this.store.upsertReceipts([
          {
            id: res.id,
            status: res.status,
            merchant: null,
            purchasedOn: null,
            currency: null,
            taxMinor: null,
            totalMinor: null,
            lines: [],
            reviewReasons: [],
            failureReason: null,
            createdAt: new Date(u.createdAt).toISOString(),
            updatedAt: 0,
          },
        ]);
        out.uploaded++;
      } catch (err) {
        const e = err instanceof ApiError ? err : new ApiError(0, 'unknown', String(err));
        if (e.status === 402) {
          // Over the monthly limit: keep the photo, stop trying until the user upgrades.
          out.quotaExceeded = true;
          await this.store.putUpload({ ...u, lastError: 'quota-exceeded', nextAttemptAt: Number.MAX_SAFE_INTEGER });
          continue;
        }
        if (e.retryable) {
          const attempts = u.attempts + 1;
          await this.store.putUpload({ ...u, attempts, lastError: e.message, nextAttemptAt: this.now() + nextDelayMs(attempts) });
          out.waiting++;
        } else {
          await this.store.putUpload({ ...u, attempts: u.attempts + 1, lastError: e.message, nextAttemptAt: Number.MAX_SAFE_INTEGER });
          out.failed++;
        }
      }
    }
    return out;
  }

  /** After an upgrade: try parked uploads again. */
  async resumeParked(): Promise<void> {
    for (const u of await this.store.listUploads()) {
      if (u.nextAttemptAt === Number.MAX_SAFE_INTEGER) await this.store.putUpload({ ...u, nextAttemptAt: 0 });
    }
  }
}
