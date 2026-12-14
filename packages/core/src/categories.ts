export const CATEGORIES = [
  'groceries',
  'dining',
  'transport',
  'household',
  'health',
  'clothing',
  'electronics',
  'entertainment',
  'other',
] as const;

export type Category = (typeof CATEGORIES)[number];

export const isCategory = (v: string): v is Category => (CATEGORIES as readonly string[]).includes(v);
