import type { BudgetRow, ReceiptDto } from '@receipts/contracts';

export const receipt = (over: Partial<ReceiptDto> = {}): ReceiptDto => ({
  id: crypto.randomUUID(),
  status: 'done',
  merchant: 'Corner Market',
  purchasedOn: '2026-12-10',
  currency: 'EUR',
  taxMinor: 0,
  totalMinor: 1250,
  lines: [
    { name: 'Milk', quantity: 2, unitPriceMinor: 125, totalMinor: 250, category: 'groceries' },
    { name: 'Pizza', quantity: 1, unitPriceMinor: 1000, totalMinor: 1000, category: 'dining' },
  ],
  reviewReasons: [],
  failureReason: null,
  createdAt: '2026-12-10T10:00:00.000Z',
  updatedAt: 1,
  ...over,
});

export const budget = (over: Partial<BudgetRow> = {}): BudgetRow => ({
  id: crypto.randomUUID(),
  category: 'dining',
  limitMinor: 2000,
  currency: 'EUR',
  updatedAt: 1,
  deleted: false,
  ...over,
});

/** A fetch that answers like the API, with a programmable server state. */
export const fakeServer = () => {
  const state = {
    budgets: new Map<string, BudgetRow>(),
    receipts: [] as ReceiptDto[],
    uploads: 0,
    failNext: [] as number[],
    pushes: 0,
  };
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const fetcher = async (url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const fail = state.failNext.shift();
    if (fail === 0) throw new TypeError('Network request failed');
    if (fail) return json(fail, { type: `https://x/problems/${fail === 402 ? 'quota-exceeded' : 'err'}`, title: 'x' });
    const u = new URL(String(url));
    if (u.pathname === '/v1/receipts' && init?.method === 'POST') {
      state.uploads++;
      return json(202, { id: crypto.randomUUID(), status: 'queued', duplicate: false });
    }
    if (u.pathname === '/v1/sync' && init?.method === 'POST') {
      state.pushes++;
      const body = JSON.parse(String(init.body)) as { budgets: BudgetRow[] };
      let applied = 0;
      for (const b of body.budgets) {
        const cur = state.budgets.get(b.id);
        if (!cur || cur.updatedAt < b.updatedAt) {
          state.budgets.set(b.id, b);
          applied++;
        }
      }
      return json(200, { applied });
    }
    if (u.pathname === '/v1/sync') {
      const cursor = Number(u.searchParams.get('cursor'));
      const budgets = [...state.budgets.values()].filter((b) => b.updatedAt > cursor);
      const receipts = state.receipts.filter((r) => r.updatedAt > cursor);
      const max = Math.max(cursor, ...budgets.map((b) => b.updatedAt), ...receipts.map((r) => r.updatedAt));
      return json(200, { cursor: String(max), budgets, receipts });
    }
    return json(404, { type: 'not-found', title: 'Not found' });
  };
  return { state, fetcher: fetcher as typeof fetch };
};
