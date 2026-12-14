import type { BudgetRow, ReceiptDto } from '@receipts/contracts';
import { type BudgetStatus, budgetStatus, CATEGORIES, type Category, daysInMonth } from '@receipts/core';

export type MonthOverview = {
  month: string; // YYYY-MM
  currency: string;
  totalMinor: number;
  byCategory: { category: Category; spentMinor: number }[];
  budgets: BudgetStatus[];
  receiptCount: number;
  needsReview: number;
};

/**
 * Month view from the local cache only, so it works offline. Receipts count by
 * purchase date; lines carry the category. One currency per view (the most used).
 */
export const monthOverview = (receipts: ReceiptDto[], budgets: BudgetRow[], today: Date): MonthOverview => {
  const month = today.toISOString().slice(0, 7);
  const inMonth = receipts.filter((r) => r.purchasedOn?.startsWith(month) && (r.status === 'done' || r.status === 'needs_review'));

  const currencyCounts = new Map<string, number>();
  for (const r of inMonth) if (r.currency) currencyCounts.set(r.currency, (currencyCounts.get(r.currency) ?? 0) + 1);
  const currency = [...currencyCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? budgets[0]?.currency ?? 'EUR';

  const spent = new Map<Category, number>();
  for (const r of inMonth) {
    if (r.currency !== currency) continue;
    for (const l of r.lines) spent.set(l.category, (spent.get(l.category) ?? 0) + l.totalMinor);
  }

  const day = today.getUTCDate();
  const dim = daysInMonth(today.getUTCFullYear(), today.getUTCMonth() + 1);

  return {
    month,
    currency,
    totalMinor: [...spent.values()].reduce((a, b) => a + b, 0),
    byCategory: CATEGORIES.map((c) => ({ category: c, spentMinor: spent.get(c) ?? 0 }))
      .filter((x) => x.spentMinor > 0)
      .sort((a, b) => b.spentMinor - a.spentMinor),
    budgets: budgets
      .filter((b) => !b.deleted && b.currency === currency)
      .map((b) => budgetStatus({ category: b.category, limitMinor: b.limitMinor }, spent.get(b.category) ?? 0, day, dim))
      .sort((a, b) => b.spentMinor / Math.max(1, b.limitMinor) - a.spentMinor / Math.max(1, a.limitMinor)),
    receiptCount: inMonth.length,
    needsReview: inMonth.filter((r) => r.status === 'needs_review').length,
  };
};
