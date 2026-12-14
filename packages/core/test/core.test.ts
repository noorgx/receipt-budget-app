import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  add,
  budgetStatus,
  daysInMonth,
  type ExtractedReceipt,
  merge,
  money,
  newer,
  parseAmount,
  reviewReasons,
  type SyncRow,
  spendByCategory,
} from '../src';

const receipt = (over: Partial<ExtractedReceipt> = {}): ExtractedReceipt => ({
  merchant: 'Corner Market',
  purchasedOn: '2026-12-10',
  currency: 'EUR',
  taxMinor: 0,
  totalMinor: 650,
  lines: [
    { name: 'Milk', quantity: 2, unitPriceMinor: 125, totalMinor: 250, category: 'groceries' },
    { name: 'Batteries', quantity: 1, unitPriceMinor: 400, totalMinor: 400, category: 'electronics' },
  ],
  ...over,
});

describe('money', () => {
  it('parses EU and US formats into cents', () => {
    expect(parseAmount('12.34')).toBe(1234);
    expect(parseAmount('12,34')).toBe(1234);
    expect(parseAmount('1.234,56')).toBe(123456);
    expect(parseAmount('1,234.56')).toBe(123456);
    expect(parseAmount('€ 7')).toBe(700);
  });

  it('refuses to add different currencies and non-integer cents', () => {
    expect(() => add(money(1, 'EUR'), money(1, 'USD'))).toThrow(RangeError);
    expect(() => money(1.5, 'EUR')).toThrow(RangeError);
  });
});

describe('receipt review', () => {
  it('accepts a receipt whose lines add up, with tax on top or inside', () => {
    expect(reviewReasons(receipt(), '2026-12-14')).toEqual([]);
    expect(reviewReasons(receipt({ taxMinor: 104, totalMinor: 754 }), '2026-12-14')).toEqual([]);
    expect(reviewReasons(receipt({ taxMinor: 104, totalMinor: 650 }), '2026-12-14')).toEqual([]);
  });

  it('flags totals that do not add up, bad line math, empty and future receipts', () => {
    expect(reviewReasons(receipt({ totalMinor: 999 }), '2026-12-14')).toContain('lines_do_not_add_up');
    expect(reviewReasons(receipt({ lines: [] }), '2026-12-14')).toContain('no_lines');
    expect(reviewReasons(receipt({ purchasedOn: '2027-01-01' }), '2026-12-14')).toContain('future_date');
    const bad = receipt();
    bad.lines[0]!.totalMinor = 300;
    expect(reviewReasons({ ...bad, totalMinor: 700 }, '2026-12-14')).toContain('line_math');
  });

  it('splits spend by category', () => {
    expect(spendByCategory(receipt())).toEqual({ groceries: 250, electronics: 400 });
  });
});

describe('budget status', () => {
  it('is ok, at risk or over', () => {
    const b = { category: 'dining' as const, limitMinor: 30_000 };
    expect(budgetStatus(b, 5_000, 15, 30).state).toBe('ok'); // projects 10 000
    expect(budgetStatus(b, 20_000, 15, 30).state).toBe('at_risk'); // projects 40 000
    expect(budgetStatus(b, 30_001, 20, 30).state).toBe('over');
  });

  it('knows month lengths, including leap years', () => {
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2026, 12)).toBe(31);
  });
});

describe('sync merge', () => {
  const row = (id: string, updatedAt: number, deviceId: string, v: number): SyncRow<{ v: number }> => ({
    id,
    updatedAt,
    deviceId,
    deleted: false,
    data: { v },
  });

  it('keeps the newest write and breaks ties on device id', () => {
    expect(newer(row('a', 1, 'x', 1), row('a', 2, 'x', 2)).data.v).toBe(2);
    expect(newer(row('a', 5, 'b', 1), row('a', 5, 'c', 2)).data.v).toBe(2);
  });

  it('converges to the same state whatever the order (property)', () => {
    const arbRow = fc.record({
      id: fc.constantFrom('a', 'b', 'c'),
      updatedAt: fc.integer({ min: 0, max: 10 }),
      deviceId: fc.constantFrom('d1', 'd2', 'd3'),
      deleted: fc.boolean(),
      data: fc.record({ v: fc.integer() }),
    });
    fc.assert(
      fc.property(fc.array(arbRow), fc.array(arbRow), (l, r) => {
        expect(merge(l, r)).toEqual(merge(r, l));
        expect(merge(merge(l, r), r)).toEqual(merge(l, r)); // idempotent
      }),
    );
  });
});
