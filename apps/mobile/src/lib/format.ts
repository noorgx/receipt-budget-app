import { format as fmt } from '@receipts/core';

export const formatMoney = (minor: number, currency: string) => fmt({ minor, currency });

export const CATEGORY_LABEL: Record<string, string> = {
  groceries: 'Groceries',
  dining: 'Dining',
  transport: 'Transport',
  household: 'Household',
  health: 'Health',
  clothing: 'Clothing',
  electronics: 'Electronics',
  entertainment: 'Entertainment',
  other: 'Other',
};

export const CATEGORY_COLOR: Record<string, string> = {
  groceries: '#2F9E44',
  dining: '#E8590C',
  transport: '#1971C2',
  household: '#9C36B5',
  health: '#C2255C',
  clothing: '#0C8599',
  electronics: '#5F3DC4',
  entertainment: '#F08C00',
  other: '#868E96',
};
