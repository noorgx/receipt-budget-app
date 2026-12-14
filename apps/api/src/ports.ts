import type { ExtractedReceipt } from '@receipts/core';

export type ImageMedia = 'image/jpeg' | 'image/png' | 'image/webp';

export type ExtractionResult =
  | { kind: 'receipt'; receipt: ExtractedReceipt; model: string; inputTokens: number; outputTokens: number }
  | { kind: 'not_a_receipt'; model: string; inputTokens: number; outputTokens: number };

/** Reads a receipt photo. Throws RetryableError for transient failures, PermanentError otherwise. */
export interface ReceiptExtractor {
  extract(image: Buffer, media: ImageMedia, today: string): Promise<ExtractionResult>;
}

export interface ImageStore {
  put(key: string, data: Buffer, media: ImageMedia): Promise<void>;
  get(key: string): Promise<Buffer>;
}

export class RetryableError extends Error {
  override name = 'RetryableError';
}

export class PermanentError extends Error {
  override name = 'PermanentError';
}
