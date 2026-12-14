export type Plan = 'free' | 'pro';

/** Scans per calendar month. Pro is "unlimited" with a fair-use cap that stops abuse. */
export const MONTHLY_SCANS: Record<Plan, number> = { free: 10, pro: 300 };

export const periodKey = (d: Date): string => d.toISOString().slice(0, 7); // YYYY-MM
