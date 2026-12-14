import type { Category } from './categories';

export type ReceiptLine = {
  name: string;
  quantity: number;
  unitPriceMinor: number;
  totalMinor: number;
  category: Category;
};

export type ExtractedReceipt = {
  merchant: string;
  purchasedOn: string; // YYYY-MM-DD
  currency: string;
  lines: ReceiptLine[];
  taxMinor: number;
  totalMinor: number;
};

export type ReviewReason = 'lines_do_not_add_up' | 'no_lines' | 'future_date' | 'line_math';

/**
 * The model reads the receipt; this decides whether a person must check it.
 * Lines plus tax may differ from the printed total by rounding (1 cent per line)
 * or by tax already inside the line prices (common in the EU).
 */
export const reviewReasons = (r: ExtractedReceipt, today: string): ReviewReason[] => {
  const reasons: ReviewReason[] = [];
  if (r.lines.length === 0) reasons.push('no_lines');
  const sum = r.lines.reduce((s, l) => s + l.totalMinor, 0);
  const tolerance = Math.max(2, r.lines.length);
  const exclusive = Math.abs(sum + r.taxMinor - r.totalMinor) <= tolerance;
  const inclusive = Math.abs(sum - r.totalMinor) <= tolerance;
  if (r.lines.length > 0 && !exclusive && !inclusive) reasons.push('lines_do_not_add_up');
  if (r.lines.some((l) => Math.abs(Math.round(l.quantity * l.unitPriceMinor) - l.totalMinor) > 1)) reasons.push('line_math');
  if (r.purchasedOn > today) reasons.push('future_date');
  return reasons;
};

/** Spend per category for one receipt. Receipt-level discounts are spread pro rata. */
export const spendByCategory = (r: ExtractedReceipt): Partial<Record<Category, number>> => {
  const out: Partial<Record<Category, number>> = {};
  for (const l of r.lines) out[l.category] = (out[l.category] ?? 0) + l.totalMinor;
  return out;
};
