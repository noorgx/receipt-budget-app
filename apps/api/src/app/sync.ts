import type { BudgetRow, ReceiptDto } from '@receipts/contracts';
import { clampUpdatedAt } from '@receipts/core';
import { and, eq, gt, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import { budgets, receipts } from '../db/schema';
import type { ReceiptService } from './receipts';

type Edit = { id: string; lines?: ReceiptDto['lines']; merchant?: string; purchasedOn?: string; updatedAt: number; deleted: boolean };

/**
 * Offline-first sync. Push: upserts that keep the newer updatedAt (last write wins
 * per row; the server clamps device clocks running ahead). Pull: everything changed
 * after the cursor. Replaying a push changes nothing.
 */
export class SyncService {
  constructor(
    private readonly db: Db,
    private readonly receiptsSvc: ReceiptService,
    private readonly now: () => number = Date.now,
  ) {}

  async push(userId: string, deviceId: string, rows: BudgetRow[], edits: Edit[]): Promise<{ applied: number }> {
    const serverNow = this.now();
    let applied = 0;
    for (const b of rows) {
      const updatedAt = clampUpdatedAt(b.updatedAt, serverNow);
      const res = await this.db
        .insert(budgets)
        .values({
          id: b.id,
          userId,
          category: b.category,
          limitMinor: b.limitMinor,
          currency: b.currency,
          deviceId,
          deleted: b.deleted,
          updatedAt,
        })
        .onConflictDoUpdate({
          target: budgets.id,
          set: { category: b.category, limitMinor: b.limitMinor, currency: b.currency, deviceId, deleted: b.deleted, updatedAt },
          // Only overwrite an older row of the same user.
          setWhere: and(eq(budgets.userId, userId), sql`${budgets.updatedAt} < ${updatedAt}`),
        })
        .returning({ id: budgets.id });
      applied += res.length;
    }
    for (const e of edits) {
      const updatedAt = clampUpdatedAt(e.updatedAt, serverNow);
      const res = await this.db
        .update(receipts)
        .set({
          ...(e.lines
            ? { lines: e.lines, totalMinor: e.lines.reduce((s, l) => s + l.totalMinor, 0), status: 'done' as const, reviewReasons: [] }
            : {}),
          ...(e.merchant !== undefined ? { merchant: e.merchant } : {}),
          ...(e.purchasedOn !== undefined ? { purchasedOn: e.purchasedOn } : {}),
          deleted: e.deleted,
          updatedAt,
        })
        .where(and(eq(receipts.id, e.id), eq(receipts.userId, userId), sql`${receipts.updatedAt} < ${updatedAt}`))
        .returning({ id: receipts.id });
      applied += res.length;
    }
    return { applied };
  }

  async pull(userId: string, cursor: number): Promise<{ cursor: string; budgets: BudgetRow[]; receipts: ReceiptDto[] }> {
    const bs = await this.db.query.budgets.findMany({
      where: and(eq(budgets.userId, userId), gt(budgets.updatedAt, cursor)),
      orderBy: (b, { asc }) => [asc(b.updatedAt)],
      limit: 500,
    });
    const rs = await this.receiptsSvc.changedSince(userId, cursor);
    const max = Math.max(cursor, ...bs.map((b) => b.updatedAt), ...rs.map((r) => r.updatedAt));
    return {
      cursor: String(max),
      budgets: bs.map((b) => ({
        id: b.id,
        category: b.category as BudgetRow['category'],
        limitMinor: b.limitMinor,
        currency: b.currency,
        updatedAt: b.updatedAt,
        deleted: b.deleted,
      })),
      receipts: rs,
    };
  }
}
