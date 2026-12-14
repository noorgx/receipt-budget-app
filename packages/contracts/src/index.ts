import { CATEGORIES } from '@receipts/core';
import { z } from 'zod';

/* ---------- What the model returns (structured output) ----------
 * Amounts stay as printed strings ("1.234,56"); code converts them to cents with
 * parseAmount, so no float ever touches money.
 */
export const ModelReceipt = z.object({
  is_receipt: z.boolean().describe('false if the image is not a shop receipt or is unreadable'),
  merchant: z.string().describe('Shop name as printed, without address'),
  purchased_on: z.string().describe('Purchase date as YYYY-MM-DD; if no year is printed, the most recent past date'),
  currency: z.string().describe('ISO 4217 code, e.g. EUR, USD'),
  lines: z
    .array(
      z.object({
        name: z.string().describe('Item name, expanded from abbreviations when obvious'),
        quantity: z.number(),
        unit_price: z.string().describe('As printed'),
        line_total: z.string().describe('As printed, after line discounts'),
        category: z.enum(CATEGORIES),
      }),
    )
    .describe('One entry per purchased item; leave out subtotal, tax, payment and change lines'),
  tax: z.string().describe('Total tax as printed, "0" if none shown'),
  total: z.string().describe('Amount paid as printed'),
});
export type ModelReceipt = z.infer<typeof ModelReceipt>;

/* ---------- API DTOs ---------- */
export const ReceiptStatus = z.enum(['queued', 'processing', 'done', 'needs_review', 'failed']);

export const ReceiptLineDto = z.object({
  name: z.string(),
  quantity: z.number(),
  unitPriceMinor: z.number().int(),
  totalMinor: z.number().int(),
  category: z.enum(CATEGORIES),
});

export const ReceiptDto = z.object({
  id: z.string().uuid(),
  status: ReceiptStatus,
  merchant: z.string().nullable(),
  purchasedOn: z.string().nullable(),
  currency: z.string().nullable(),
  taxMinor: z.number().int().nullable(),
  totalMinor: z.number().int().nullable(),
  lines: z.array(ReceiptLineDto),
  reviewReasons: z.array(z.string()),
  failureReason: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.number().int(),
});
export type ReceiptDto = z.infer<typeof ReceiptDto>;

export const UploadAccepted = z.object({ id: z.string().uuid(), status: ReceiptStatus, duplicate: z.boolean() });

export const RegisterDevice = z.object({
  installationId: z.string().uuid(),
  platform: z.enum(['ios', 'android', 'web']),
});
export const DeviceToken = z.object({ userId: z.string().uuid(), token: z.string() });

export const Me = z.object({
  userId: z.string().uuid(),
  plan: z.enum(['free', 'pro']),
  scansUsed: z.number().int(),
  scansLimit: z.number().int(),
  period: z.string(),
});

export const BudgetRow = z.object({
  id: z.string().uuid(),
  category: z.enum(CATEGORIES),
  limitMinor: z.number().int().nonnegative(),
  currency: z.string().length(3),
  updatedAt: z.number().int(),
  deleted: z.boolean(),
});
export type BudgetRow = z.infer<typeof BudgetRow>;

/** Manual edits the user makes to an extracted receipt (category fixes, line corrections). */
export const ReceiptEdit = z.object({
  id: z.string().uuid(),
  lines: z.array(ReceiptLineDto).optional(),
  merchant: z.string().optional(),
  purchasedOn: z.string().optional(),
  updatedAt: z.number().int(),
  deleted: z.boolean().default(false),
});

export const SyncPush = z.object({
  deviceId: z.string().uuid(),
  budgets: z.array(BudgetRow).max(500).default([]),
  receiptEdits: z.array(ReceiptEdit).max(500).default([]),
});
export const SyncAck = z.object({ applied: z.number().int() });

export const SyncPull = z.object({
  cursor: z.string(),
  budgets: z.array(BudgetRow),
  receipts: z.array(ReceiptDto),
});

export const Problem = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  detail: z.string().optional(),
  instance: z.string().optional(),
  requestId: z.string().optional(),
});
