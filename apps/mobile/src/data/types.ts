import type { BudgetRow, ReceiptDto } from '@receipts/contracts';

export type PendingUpload = {
  localId: string;
  fileUri: string;
  media: 'image/jpeg';
  createdAt: number;
  attempts: number;
  nextAttemptAt: number;
  lastError: string | null;
  receiptId: string | null; // set once the server accepted it
};

export type ReceiptEditMutation = {
  id: string;
  lines?: ReceiptDto['lines'];
  merchant?: string;
  updatedAt: number;
  deleted: boolean;
};

/** Everything the app keeps on the device. SQLite in the app, in memory in tests. */
export interface LocalStore {
  getMeta(key: string): Promise<string | null>;
  setMeta(key: string, value: string): Promise<void>;

  listBudgets(): Promise<BudgetRow[]>;
  upsertBudgets(rows: BudgetRow[]): Promise<void>;

  listReceipts(): Promise<ReceiptDto[]>;
  upsertReceipts(rows: ReceiptDto[]): Promise<void>;

  /** Local changes not yet acknowledged by the server. */
  pendingBudgets(): Promise<BudgetRow[]>;
  markBudgetPending(row: BudgetRow): Promise<void>;
  clearPendingBudgets(ids: string[]): Promise<void>;
  pendingEdits(): Promise<ReceiptEditMutation[]>;
  addPendingEdit(e: ReceiptEditMutation): Promise<void>;
  clearPendingEdits(ids: string[]): Promise<void>;

  listUploads(): Promise<PendingUpload[]>;
  putUpload(u: PendingUpload): Promise<void>;
  removeUpload(localId: string): Promise<void>;
}
