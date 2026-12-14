import type { BudgetRow, ReceiptDto } from '@receipts/contracts';
import { newer, type SyncRow } from '@receipts/core';
import type { Api } from './api';
import type { LocalStore } from './types';

const CURSOR = 'sync.cursor';

const asRow = (b: BudgetRow, deviceId: string): SyncRow<BudgetRow> => ({
  id: b.id,
  updatedAt: b.updatedAt,
  deviceId,
  deleted: b.deleted,
  data: b,
});

/**
 * Push what changed here, then pull what changed elsewhere. Pending local rows win
 * over pulled rows only if they are newer (same rule as the server), so a slow
 * push cannot be undone by its own echo. Safe to run any number of times.
 */
export class SyncEngine {
  private running: Promise<SyncResult> | null = null;

  constructor(
    private readonly store: LocalStore,
    private readonly api: Api,
    private readonly deviceId: string,
  ) {}

  /** Concurrent callers share one run. */
  sync(): Promise<SyncResult> {
    this.running ??= this.run().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async run(): Promise<SyncResult> {
    const budgets = await this.store.pendingBudgets();
    const edits = await this.store.pendingEdits();
    let pushed = 0;
    if (budgets.length || edits.length) {
      await this.api.push(this.deviceId, budgets, edits);
      await this.store.clearPendingBudgets(budgets.map((b) => b.id));
      await this.store.clearPendingEdits(edits.map((e) => e.id));
      pushed = budgets.length + edits.length;
    }

    const cursor = (await this.store.getMeta(CURSOR)) ?? '0';
    const page = await this.api.pull(cursor);

    // A pulled row replaces the local copy unless a newer local edit is still pending
    // (made while this sync ran); that edit goes up on the next push.
    const pending = new Map((await this.store.pendingBudgets()).map((b) => [b.id, b]));
    const accepted = page.budgets.filter((remote) => {
      const local = pending.get(remote.id);
      return !local || newer(asRow(local, this.deviceId), asRow(remote, 'server')).data === remote;
    });
    await this.store.upsertBudgets(accepted);
    await this.store.upsertReceipts(page.receipts as ReceiptDto[]);
    await this.store.setMeta(CURSOR, page.cursor);

    return { pushed, pulledBudgets: page.budgets.length, pulledReceipts: page.receipts.length };
  }
}

export type SyncResult = { pushed: number; pulledBudgets: number; pulledReceipts: number };
