import { MemoryStore } from './memory-store';

/** Web preview only: keep data in memory (no WASM SQLite in the bundle). */
export class SqliteStore extends MemoryStore {
  static async open(): Promise<SqliteStore> {
    return new SqliteStore();
  }
}
