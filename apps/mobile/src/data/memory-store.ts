import type { BudgetRow, ReceiptDto } from '@receipts/contracts';
import type { LocalStore, PendingUpload, ReceiptEditMutation } from './types';

/** In-memory LocalStore for tests and the web preview. */
export class MemoryStore implements LocalStore {
  meta = new Map<string, string>();
  budgets = new Map<string, BudgetRow>();
  receipts = new Map<string, ReceiptDto>();
  pendingB = new Map<string, BudgetRow>();
  pendingE = new Map<string, ReceiptEditMutation>();
  uploads = new Map<string, PendingUpload>();

  async getMeta(k: string) {
    return this.meta.get(k) ?? null;
  }
  async setMeta(k: string, v: string) {
    this.meta.set(k, v);
  }
  async listBudgets() {
    return [...this.budgets.values()].filter((b) => !b.deleted);
  }
  async upsertBudgets(rows: BudgetRow[]) {
    for (const r of rows) this.budgets.set(r.id, r);
  }
  async listReceipts() {
    return [...this.receipts.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  async upsertReceipts(rows: ReceiptDto[]) {
    for (const r of rows) this.receipts.set(r.id, r);
  }
  async pendingBudgets() {
    return [...this.pendingB.values()];
  }
  async markBudgetPending(row: BudgetRow) {
    this.pendingB.set(row.id, row);
    this.budgets.set(row.id, row);
  }
  async clearPendingBudgets(ids: string[]) {
    for (const id of ids) this.pendingB.delete(id);
  }
  async pendingEdits() {
    return [...this.pendingE.values()];
  }
  async addPendingEdit(e: ReceiptEditMutation) {
    this.pendingE.set(e.id, e);
  }
  async clearPendingEdits(ids: string[]) {
    for (const id of ids) this.pendingE.delete(id);
  }
  async listUploads() {
    return [...this.uploads.values()].sort((a, b) => a.createdAt - b.createdAt);
  }
  async putUpload(u: PendingUpload) {
    this.uploads.set(u.localId, u);
  }
  async removeUpload(id: string) {
    this.uploads.delete(id);
  }
}
