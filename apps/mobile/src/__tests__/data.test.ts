import { Api } from '@/data/api';
import { MemoryStore } from '@/data/memory-store';
import { monthOverview } from '@/data/overview';
import { SyncEngine } from '@/data/sync-engine';
import { nextDelayMs, UploadQueue } from '@/data/upload-queue';
import { budget, fakeServer, receipt } from './fixtures';

const setup = () => {
  const server = fakeServer();
  const store = new MemoryStore();
  const api = new Api('https://api.test', async () => 'token', server.fetcher);
  return { server, store, api };
};

describe('sync engine', () => {
  it('pushes pending budgets, clears them, and pulls server changes', async () => {
    const { server, store, api } = setup();
    server.state.receipts.push(receipt({ updatedAt: 50 }));
    await store.markBudgetPending(budget({ updatedAt: 10 }));

    const res = await new SyncEngine(store, api, 'device-a').sync();

    expect(res).toEqual({ pushed: 1, pulledBudgets: 1, pulledReceipts: 1 });
    expect(await store.pendingBudgets()).toHaveLength(0);
    expect(await store.listReceipts()).toHaveLength(1);
    expect(await store.getMeta('sync.cursor')).toBe('50');
  });

  it('keeps pending budgets when the push fails, so nothing is lost offline', async () => {
    const { server, store, api } = setup();
    await store.markBudgetPending(budget());
    server.state.failNext.push(0);

    await expect(new SyncEngine(store, api, 'd').sync()).rejects.toThrow();
    expect(await store.pendingBudgets()).toHaveLength(1);
  });

  it('runs once when called twice at the same time', async () => {
    const { server, store, api } = setup();
    await store.markBudgetPending(budget());
    const engine = new SyncEngine(store, api, 'd');
    await Promise.all([engine.sync(), engine.sync()]);
    expect(server.state.pushes).toBe(1);
  });

  it('does not let an older server row overwrite a newer local edit made during sync', async () => {
    const { server, store, api } = setup();
    const id = crypto.randomUUID();
    server.state.budgets.set(id, budget({ id, limitMinor: 1000, updatedAt: 5 }));
    await store.markBudgetPending(budget({ id, limitMinor: 9999, updatedAt: 999 }));
    server.state.failNext.push(503); // push fails, local edit stays pending

    await expect(new SyncEngine(store, api, 'd').sync()).rejects.toThrow();
    expect((await store.listBudgets()).find((b) => b.id === id)?.limitMinor).toBe(9999);
  });
});

describe('upload queue', () => {
  // On a device React Native's FormData takes {uri, name, type}; Node's FormData (Jest) needs a Blob.
  const reader = async (uri: string) => new Blob([uri], { type: 'image/jpeg' });

  it('uploads queued photos and removes them', async () => {
    const { server, store, api } = setup();
    const q = new UploadQueue(store, api, reader);
    await q.enqueue('file:///a.jpg', 'l1');
    await q.enqueue('file:///b.jpg', 'l2');

    expect(await q.drain()).toMatchObject({ uploaded: 2, waiting: 0 });
    expect(server.state.uploads).toBe(2);
    expect(await store.listUploads()).toHaveLength(0);
    expect(await store.listReceipts()).toHaveLength(2);
  });

  it('keeps a photo and backs off when offline or the server fails', async () => {
    const { server, store, api } = setup();
    let now = 1_000;
    const q = new UploadQueue(store, api, reader, () => now);
    await q.enqueue('file:///a.jpg', 'l1');
    server.state.failNext.push(0);

    expect(await q.drain()).toMatchObject({ uploaded: 0, waiting: 1 });
    const [u] = await store.listUploads();
    expect(u?.attempts).toBe(1);
    expect(u!.nextAttemptAt).toBeGreaterThan(now);

    expect(await q.drain()).toMatchObject({ uploaded: 0, waiting: 1 }); // still backing off
    now = u!.nextAttemptAt;
    expect(await q.drain()).toMatchObject({ uploaded: 1 });
  });

  it('parks uploads at the monthly limit until the user upgrades', async () => {
    const { server, store, api } = setup();
    const q = new UploadQueue(store, api, reader);
    await q.enqueue('file:///a.jpg', 'l1');
    server.state.failNext.push(402);

    expect((await q.drain()).quotaExceeded).toBe(true);
    expect(await q.drain()).toMatchObject({ uploaded: 0, waiting: 1 }); // parked, not retried
    await q.resumeParked();
    expect(await q.drain()).toMatchObject({ uploaded: 1 });
  });

  it('backs off with equal jitter and a 5 minute cap', () => {
    expect(nextDelayMs(1, () => 0)).toBe(2000);
    expect(nextDelayMs(1, () => 1)).toBe(4000);
    expect(nextDelayMs(20, () => 1)).toBe(300_000);
  });
});

describe('month overview', () => {
  it('totals the month by category and rates budgets', () => {
    const o = monthOverview(
      [receipt(), receipt({ purchasedOn: '2026-11-30' }), receipt({ status: 'queued', purchasedOn: null, lines: [] })],
      [budget({ category: 'dining', limitMinor: 1500 })],
      new Date('2026-12-15T12:00:00Z'),
    );
    expect(o.totalMinor).toBe(1250);
    expect(o.byCategory.map((c) => c.category)).toEqual(['dining', 'groceries']);
    expect(o.budgets[0]).toMatchObject({ category: 'dining', spentMinor: 1000, state: 'at_risk' }); // on pace for 2067
    expect(o.receiptCount).toBe(1);
  });

  it('counts receipts that need review', () => {
    const o = monthOverview([receipt({ status: 'needs_review' })], [], new Date('2026-12-15T12:00:00Z'));
    expect(o.needsReview).toBe(1);
  });
});

describe('api client', () => {
  it('calls the global fetch unbound, as browsers require', async () => {
    const original = globalThis.fetch;
    globalThis.fetch = function (this: unknown) {
      if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation');
      return Promise.resolve(
        new Response(JSON.stringify({ userId: crypto.randomUUID(), plan: 'free', scansUsed: 0, scansLimit: 10, period: '2026-12' }), {
          status: 200,
        }),
      );
    } as typeof fetch;
    try {
      await expect(new Api('https://api.test', async () => 't').me()).resolves.toMatchObject({ plan: 'free' });
    } finally {
      globalThis.fetch = original;
    }
  });
});
