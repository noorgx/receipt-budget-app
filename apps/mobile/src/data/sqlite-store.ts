import type { BudgetRow, ReceiptDto } from '@receipts/contracts';
import * as SQLite from 'expo-sqlite';
import type { LocalStore, PendingUpload, ReceiptEditMutation } from './types';

/**
 * Rows are stored as JSON documents keyed by id: the server owns the schema
 * (contracts package), the device only caches and queues.
 */
const MIGRATIONS = [
  `CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS docs (kind TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL, sort TEXT, PRIMARY KEY (kind, id));
   CREATE INDEX IF NOT EXISTS docs_kind_sort ON docs (kind, sort);`,
];

type Kind = 'budget' | 'receipt' | 'pending_budget' | 'pending_edit' | 'upload';

export class SqliteStore implements LocalStore {
  private constructor(private readonly db: SQLite.SQLiteDatabase) {}

  static async open(name = 'receipts.db'): Promise<SqliteStore> {
    const db = await SQLite.openDatabaseAsync(name);
    await db.execAsync('PRAGMA journal_mode = WAL;');
    const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    const from = row?.user_version ?? 0;
    for (let v = from; v < MIGRATIONS.length; v++) {
      await db.withTransactionAsync(async () => {
        await db.execAsync(MIGRATIONS[v]!);
        await db.execAsync(`PRAGMA user_version = ${v + 1}`);
      });
    }
    return new SqliteStore(db);
  }

  private async all<T>(kind: Kind): Promise<T[]> {
    const rows = await this.db.getAllAsync<{ body: string }>('SELECT body FROM docs WHERE kind = ? ORDER BY sort DESC', kind);
    return rows.map((r) => JSON.parse(r.body) as T);
  }

  private async put(kind: Kind, id: string, body: unknown, sort: string | number = ''): Promise<void> {
    await this.db.runAsync(
      'INSERT OR REPLACE INTO docs (kind, id, body, sort) VALUES (?, ?, ?, ?)',
      kind,
      id,
      JSON.stringify(body),
      String(sort),
    );
  }

  private async del(kind: Kind, ids: string[]): Promise<void> {
    for (const id of ids) await this.db.runAsync('DELETE FROM docs WHERE kind = ? AND id = ?', kind, id);
  }

  async getMeta(key: string) {
    const r = await this.db.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key = ?', key);
    return r?.value ?? null;
  }
  async setMeta(key: string, value: string) {
    await this.db.runAsync('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', key, value);
  }
  async listBudgets() {
    return (await this.all<BudgetRow>('budget')).filter((b) => !b.deleted);
  }
  async upsertBudgets(rows: BudgetRow[]) {
    await this.db.withTransactionAsync(async () => {
      for (const r of rows) await this.put('budget', r.id, r, r.updatedAt);
    });
  }
  async listReceipts() {
    return this.all<ReceiptDto>('receipt');
  }
  async upsertReceipts(rows: ReceiptDto[]) {
    await this.db.withTransactionAsync(async () => {
      for (const r of rows) await this.put('receipt', r.id, r, r.createdAt);
    });
  }
  async pendingBudgets() {
    return this.all<BudgetRow>('pending_budget');
  }
  async markBudgetPending(row: BudgetRow) {
    await this.db.withTransactionAsync(async () => {
      await this.put('pending_budget', row.id, row, row.updatedAt);
      await this.put('budget', row.id, row, row.updatedAt);
    });
  }
  async clearPendingBudgets(ids: string[]) {
    await this.del('pending_budget', ids);
  }
  async pendingEdits() {
    return this.all<ReceiptEditMutation>('pending_edit');
  }
  async addPendingEdit(e: ReceiptEditMutation) {
    await this.put('pending_edit', e.id, e, e.updatedAt);
  }
  async clearPendingEdits(ids: string[]) {
    await this.del('pending_edit', ids);
  }
  async listUploads() {
    return (await this.all<PendingUpload>('upload')).sort((a, b) => a.createdAt - b.createdAt);
  }
  async putUpload(u: PendingUpload) {
    await this.put('upload', u.localId, u, u.createdAt);
  }
  async removeUpload(localId: string) {
    await this.del('upload', [localId]);
  }
}
