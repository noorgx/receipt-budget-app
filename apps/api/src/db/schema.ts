import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  char,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: uuid('id').primaryKey(),
  plan: text('plan', { enum: ['free', 'pro'] })
    .notNull()
    .default('free'),
  planExpiresAt: timestamp('plan_expires_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const devices = pgTable('devices', {
  installationId: uuid('installation_id').primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  platform: text('platform').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const receipts = pgTable(
  'receipts',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    imageSha256: char('image_sha256', { length: 64 }).notNull(),
    imageKey: text('image_key').notNull(),
    status: text('status', { enum: ['queued', 'processing', 'done', 'needs_review', 'failed'] }).notNull(),
    merchant: text('merchant'),
    purchasedOn: text('purchased_on'),
    currency: char('currency', { length: 3 }),
    taxMinor: integer('tax_minor'),
    totalMinor: integer('total_minor'),
    lines: jsonb('lines').$type<unknown[]>().notNull().default(sql`'[]'::jsonb`),
    reviewReasons: jsonb('review_reasons').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    failureReason: text('failure_reason'),
    model: text('model'),
    inputTokens: integer('input_tokens'),
    outputTokens: integer('output_tokens'),
    attempts: smallint('attempts').notNull().default(0),
    deleted: boolean('deleted').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (t) => [
    // Same photo twice for one user is one receipt: no second scan charged.
    uniqueIndex('receipts_user_image').on(t.userId, t.imageSha256),
    index('receipts_user_updated').on(t.userId, t.updatedAt),
  ],
);

export const budgets = pgTable(
  'budgets',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    category: text('category').notNull(),
    limitMinor: integer('limit_minor').notNull(),
    currency: char('currency', { length: 3 }).notNull(),
    deviceId: uuid('device_id').notNull(),
    deleted: boolean('deleted').notNull().default(false),
    updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
  },
  (t) => [index('budgets_user_updated').on(t.userId, t.updatedAt)],
);

export const usage = pgTable(
  'usage',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    period: char('period', { length: 7 }).notNull(),
    scans: integer('scans').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.period] })],
);

export const webhookEvents = pgTable('webhook_events', {
  id: text('id').primaryKey(),
  type: text('type').notNull(),
  receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
});
