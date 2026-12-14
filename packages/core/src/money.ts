/** Amounts are integer minor units (cents) with an ISO 4217 code. Never floats. */
export type Money = { readonly minor: number; readonly currency: string };

export const money = (minor: number, currency: string): Money => {
  if (!Number.isInteger(minor)) throw new RangeError(`minor units must be an integer, got ${minor}`);
  return { minor, currency: currency.toUpperCase() };
};

export const add = (a: Money, b: Money): Money => {
  if (a.currency !== b.currency) throw new RangeError(`currency mismatch ${a.currency} vs ${b.currency}`);
  return money(a.minor + b.minor, a.currency);
};

/** Parses "12.34", "12,34", "1.234,56", "1,234.56" into minor units (2 decimals). */
export const parseAmount = (raw: string): number => {
  const s = raw.trim().replace(/[^\d.,-]/g, '');
  const lastSep = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
  const hasDecimals = lastSep !== -1 && s.length - lastSep - 1 === 2;
  const whole = (hasDecimals ? s.slice(0, lastSep) : s).replace(/[.,]/g, '');
  const frac = hasDecimals ? s.slice(lastSep + 1) : '00';
  const n = Number(`${whole || '0'}${frac}`);
  if (!Number.isFinite(n)) throw new RangeError(`not an amount: ${raw}`);
  return n;
};

export const format = (m: Money, locale = 'en'): string =>
  new Intl.NumberFormat(locale, { style: 'currency', currency: m.currency }).format(m.minor / 100);
