import type { Category } from './categories';

export type Budget = { category: Category; limitMinor: number };

export type BudgetStatus = {
  category: Category;
  limitMinor: number;
  spentMinor: number;
  remainingMinor: number;
  /** Spend at month end if the current daily pace holds. */
  projectedMinor: number;
  state: 'ok' | 'at_risk' | 'over';
};

/**
 * at_risk when the projection passes the limit before the money runs out;
 * over once spend passes it. dayOfMonth is 1-based, inclusive of today.
 */
export const budgetStatus = (b: Budget, spentMinor: number, dayOfMonth: number, daysInMonth: number): BudgetStatus => {
  if (dayOfMonth < 1 || dayOfMonth > daysInMonth) throw new RangeError('dayOfMonth out of range');
  const projectedMinor = Math.round((spentMinor / dayOfMonth) * daysInMonth);
  const state = spentMinor > b.limitMinor ? 'over' : projectedMinor > b.limitMinor ? 'at_risk' : 'ok';
  return {
    category: b.category,
    limitMinor: b.limitMinor,
    spentMinor,
    remainingMinor: b.limitMinor - spentMinor,
    projectedMinor,
    state,
  };
};

export const daysInMonth = (year: number, month1: number): number => new Date(Date.UTC(year, month1, 0)).getUTCDate();
