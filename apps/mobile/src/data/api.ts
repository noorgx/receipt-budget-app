import { type BudgetRow, DeviceToken, Me, ReceiptDto, SyncAck, SyncPull, UploadAccepted } from '@receipts/contracts';
import type { z } from 'zod';
import type { ReceiptEditMutation } from './types';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly type: string,
    message: string,
  ) {
    super(message);
  }
  /** Worth retrying later: network trouble, rate limits, server errors. */
  get retryable() {
    return this.status === 0 || this.status === 408 || this.status === 429 || this.status >= 500;
  }
}

export type Fetch = typeof fetch;

/** Typed client for the API. Every response is parsed with the shared zod schema. */
export class Api {
  constructor(
    private readonly baseUrl: string,
    private readonly token: () => Promise<string | null>,
    // Wrapped: calling the global fetch as a method (this.fetcher(...)) throws "Illegal invocation" in browsers.
    private readonly fetcher: Fetch = (input, init) => fetch(input, init),
    private readonly timeoutMs = 20_000,
  ) {}

  private async call<T extends z.ZodTypeAny>(path: string, schema: T, init: RequestInit = {}): Promise<z.infer<T>> {
    const token = await this.token();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    let res: Response;
    try {
      res = await this.fetcher(`${this.baseUrl}${path}`, {
        ...init,
        signal: ctrl.signal,
        headers: { accept: 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(init.headers ?? {}) },
      });
    } catch (err) {
      throw new ApiError(0, 'network', (err as Error).message);
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { type?: string; title?: string; detail?: string };
      throw new ApiError(res.status, body.type?.split('/').pop() ?? 'error', body.detail ?? body.title ?? res.statusText);
    }
    return schema.parse(await res.json());
  }

  register(installationId: string, platform: 'ios' | 'android' | 'web') {
    return this.call('/v1/devices', DeviceToken, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ installationId, platform }),
    });
  }

  me() {
    return this.call('/v1/me', Me);
  }

  uploadReceipt(form: FormData) {
    return this.call('/v1/receipts', UploadAccepted, { method: 'POST', body: form });
  }

  receipt(id: string) {
    return this.call(`/v1/receipts/${id}`, ReceiptDto);
  }

  push(deviceId: string, budgets: BudgetRow[], receiptEdits: ReceiptEditMutation[]) {
    return this.call('/v1/sync', SyncAck, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ deviceId, budgets, receiptEdits }),
    });
  }

  pull(cursor: string) {
    return this.call(`/v1/sync?cursor=${encodeURIComponent(cursor)}`, SyncPull);
  }
}
