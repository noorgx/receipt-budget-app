import { createHash } from 'node:crypto';
import type { ReceiptDto } from '@receipts/contracts';
import { MONTHLY_SCANS, type Plan, periodKey, reviewReasons } from '@receipts/core';
import { and, eq, gt, sql } from 'drizzle-orm';
import { v7 as uuidv7 } from 'uuid';
import type { Db } from '../db/client';
import { receipts, usage, users } from '../db/schema';
import type { ExtractionResult, ImageMedia, ImageStore } from '../ports';
import { AppError, notFound, quotaExceeded } from './errors';

export type Clock = () => Date;

export const effectivePlan = (u: { plan: Plan; planExpiresAt: Date | null }, now: Date): Plan =>
  u.plan === 'pro' && (u.planExpiresAt === null || u.planExpiresAt > now) ? 'pro' : 'free';

export type Enqueue = (receiptId: string) => Promise<void>;

export class ReceiptService {
  constructor(
    private readonly db: Db,
    private readonly images: ImageStore,
    private readonly enqueue: Enqueue,
    private readonly now: Clock = () => new Date(),
  ) {}

  /**
   * Store the photo, charge one scan, queue extraction. The same photo again
   * (same SHA-256 for this user) returns the first receipt and charges nothing.
   */
  async upload(
    userId: string,
    image: Buffer,
    media: ImageMedia,
  ): Promise<{ id: string; status: ReceiptDto['status']; duplicate: boolean }> {
    const sha = createHash('sha256').update(image).digest('hex');
    const existing = await this.db.query.receipts.findFirst({ where: and(eq(receipts.userId, userId), eq(receipts.imageSha256, sha)) });
    if (existing) return { id: existing.id, status: existing.status, duplicate: true };

    const now = this.now();
    const user = await this.db.query.users.findFirst({ where: eq(users.id, userId) });
    if (!user) throw notFound();
    const limit = MONTHLY_SCANS[effectivePlan(user, now)];

    const id = uuidv7();
    const key = `${userId}/${id}.${media.split('/')[1]}`;
    await this.images.put(key, image, media);

    const inserted = await this.db.transaction(async (tx) => {
      // Atomic quota: the conditional upsert only counts when under the limit.
      const period = periodKey(now);
      const charged = await tx
        .insert(usage)
        .values({ userId, period, scans: 1 })
        .onConflictDoUpdate({
          target: [usage.userId, usage.period],
          set: { scans: sql`${usage.scans} + 1` },
          setWhere: sql`${usage.scans} < ${limit}`,
        })
        .returning({ scans: usage.scans });
      if (charged.length === 0) throw quotaExceeded(limit);

      const rows = await tx
        .insert(receipts)
        .values({ id, userId, imageSha256: sha, imageKey: key, status: 'queued', updatedAt: now.getTime() })
        .onConflictDoNothing({ target: [receipts.userId, receipts.imageSha256] })
        .returning({ id: receipts.id });
      if (rows.length === 0) {
        // Lost a race with a parallel upload of the same photo: undo the charge, return theirs.
        await tx
          .update(usage)
          .set({ scans: sql`${usage.scans} - 1` })
          .where(and(eq(usage.userId, userId), eq(usage.period, period)));
        return null;
      }
      return rows[0]!.id;
    });

    if (inserted === null) {
      const winner = await this.db.query.receipts.findFirst({ where: and(eq(receipts.userId, userId), eq(receipts.imageSha256, sha)) });
      return { id: winner!.id, status: winner!.status, duplicate: true };
    }

    await this.enqueue(inserted);
    return { id: inserted, status: 'queued', duplicate: false };
  }

  async get(userId: string, id: string): Promise<ReceiptDto> {
    const r = await this.db.query.receipts.findFirst({
      where: and(eq(receipts.id, id), eq(receipts.userId, userId), eq(receipts.deleted, false)),
    });
    if (!r) throw notFound();
    return toDto(r);
  }

  async changedSince(userId: string, since: number): Promise<ReceiptDto[]> {
    const rows = await this.db.query.receipts.findMany({
      where: and(eq(receipts.userId, userId), gt(receipts.updatedAt, since)),
      orderBy: (r, { asc }) => [asc(r.updatedAt)],
      limit: 500,
    });
    return rows.map(toDto);
  }

  /** Called by the worker. Idempotent: a finished receipt is never processed twice. */
  async markProcessing(id: string): Promise<{ imageKey: string; media: ImageMedia } | null> {
    const rows = await this.db
      .update(receipts)
      .set({ status: 'processing', attempts: sql`${receipts.attempts} + 1`, updatedAt: this.now().getTime() })
      .where(and(eq(receipts.id, id), sql`${receipts.status} in ('queued', 'processing')`))
      .returning({ imageKey: receipts.imageKey });
    if (rows.length === 0) return null;
    const ext = rows[0]!.imageKey.split('.').pop();
    return { imageKey: rows[0]!.imageKey, media: `image/${ext === 'jpg' ? 'jpeg' : ext}` as ImageMedia };
  }

  async complete(id: string, result: ExtractionResult): Promise<void> {
    const now = this.now();
    if (result.kind === 'not_a_receipt') {
      await this.db
        .update(receipts)
        .set({
          status: 'failed',
          failureReason: 'not_a_receipt',
          model: result.model,
          inputTokens: result.inputTokens,
          outputTokens: result.outputTokens,
          updatedAt: now.getTime(),
        })
        .where(eq(receipts.id, id));
      return;
    }
    const r = result.receipt;
    const reasons = reviewReasons(r, now.toISOString().slice(0, 10));
    await this.db
      .update(receipts)
      .set({
        status: reasons.length ? 'needs_review' : 'done',
        merchant: r.merchant,
        purchasedOn: r.purchasedOn,
        currency: r.currency,
        taxMinor: r.taxMinor,
        totalMinor: r.totalMinor,
        lines: r.lines,
        reviewReasons: reasons,
        model: result.model,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
        failureReason: null,
        updatedAt: now.getTime(),
      })
      .where(eq(receipts.id, id));
  }

  /** Out of retries (system fault, not the user's): mark failed and give the scan back. */
  async failAndRefund(id: string, reason: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const rows = await tx
        .update(receipts)
        .set({ status: 'failed', failureReason: reason.slice(0, 300), updatedAt: this.now().getTime() })
        .where(and(eq(receipts.id, id), sql`${receipts.status} in ('queued', 'processing')`))
        .returning({ userId: receipts.userId, createdAt: receipts.createdAt });
      const row = rows[0];
      if (!row) return;
      await tx
        .update(usage)
        .set({ scans: sql`greatest(${usage.scans} - 1, 0)` })
        .where(and(eq(usage.userId, row.userId), eq(usage.period, periodKey(row.createdAt))));
    });
  }

  async usageFor(userId: string): Promise<{ plan: Plan; used: number; limit: number; period: string }> {
    const now = this.now();
    const user = await this.db.query.users.findFirst({ where: eq(users.id, userId) });
    if (!user) throw new AppError(401, 'unauthenticated', 'Unknown user');
    const plan = effectivePlan(user, now);
    const period = periodKey(now);
    const u = await this.db.query.usage.findFirst({ where: and(eq(usage.userId, userId), eq(usage.period, period)) });
    return { plan, used: u?.scans ?? 0, limit: MONTHLY_SCANS[plan], period };
  }
}

export const toDto = (r: typeof receipts.$inferSelect): ReceiptDto => ({
  id: r.id,
  status: r.status,
  merchant: r.merchant,
  purchasedOn: r.purchasedOn,
  currency: r.currency,
  taxMinor: r.taxMinor,
  totalMinor: r.totalMinor,
  lines: r.lines as ReceiptDto['lines'],
  reviewReasons: r.reviewReasons,
  failureReason: r.failureReason,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt,
});
