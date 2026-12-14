/**
 * Offline-first sync: every row carries a client-generated id, an updatedAt
 * (ms, from the device clock) and a deleted flag. Last write wins per row;
 * ties break on device id, then on content, so every device converges to the same state.
 */
export type SyncRow<T> = { id: string; updatedAt: number; deviceId: string; deleted: boolean; data: T };

export const newer = <T>(a: SyncRow<T>, b: SyncRow<T>): SyncRow<T> => {
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt ? a : b;
  if (a.deviceId !== b.deviceId) return a.deviceId > b.deviceId ? a : b;
  // Same device, same millisecond (a double tap): compare content so every order picks the same row.
  const ka = JSON.stringify([a.deleted, a.data]);
  const kb = JSON.stringify([b.deleted, b.data]);
  return ka >= kb ? a : b;
};

export const merge = <T>(local: readonly SyncRow<T>[], remote: readonly SyncRow<T>[]): SyncRow<T>[] => {
  const byId = new Map<string, SyncRow<T>>();
  for (const r of [...local, ...remote]) {
    const cur = byId.get(r.id);
    byId.set(r.id, cur ? newer(cur, r) : r);
  }
  return [...byId.values()].sort((x, y) => x.id.localeCompare(y.id));
};

/** Clock skew guard: the server clamps future timestamps to its own clock. */
export const clampUpdatedAt = (updatedAt: number, serverNow: number, maxSkewMs = 5 * 60_000): number =>
  Math.min(updatedAt, serverNow + maxSkewMs);
