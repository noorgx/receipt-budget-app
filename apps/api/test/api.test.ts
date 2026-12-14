import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { photo, startHarness } from './harness';

let h: Awaited<ReturnType<typeof startHarness>>;
beforeAll(async () => {
  h = await startHarness();
});
afterAll(async () => h?.stop());

const auth = (token: string) => ({ authorization: `Bearer ${token}` });

describe('devices', () => {
  it('returns the same user for the same installation', async () => {
    const id = crypto.randomUUID();
    const a = await h.register(id);
    const b = await h.register(id);
    expect(a.userId).toBe(b.userId);
  });

  it('rejects requests without a valid token as problem details', async () => {
    const res = await h.app.request('/v1/me', { headers: { authorization: 'Bearer nope' } });
    expect(res.status).toBe(401);
    expect(res.headers.get('content-type')).toContain('application/problem+json');
    expect(((await res.json()) as { requestId: string }).requestId).toBeTruthy();
  });

  it('validates bodies with 422 and field errors', async () => {
    const res = await h.app.request('/v1/devices', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ installationId: 'x' }),
    });
    expect(res.status).toBe(422);
  });
});

describe('receipt upload', () => {
  it('queues a photo, charges one scan, and dedupes the same photo', async () => {
    const { token } = await h.register();
    const first = await h.upload(token, photo(1));
    expect(first.status).toBe(202);
    const a = (await first.json()) as { id: string; duplicate: boolean };
    expect(a.duplicate).toBe(false);

    const again = await h.upload(token, photo(1));
    expect(again.status).toBe(200);
    expect(((await again.json()) as { id: string }).id).toBe(a.id);

    const me = (await (await h.app.request('/v1/me', { headers: auth(token) })).json()) as {
      scansUsed: number;
      scansLimit: number;
      plan: string;
    };
    expect(me).toMatchObject({ scansUsed: 1, scansLimit: 10, plan: 'free' });
    expect(await h.c.queues.extract.getJob(a.id)).toBeTruthy();
  });

  it('stops free users at 10 scans a month with 402', async () => {
    const { token } = await h.register();
    for (let i = 0; i < 10; i++) expect((await h.upload(token, photo(100 + i))).status).toBe(202);
    const res = await h.upload(token, photo(200));
    expect(res.status).toBe(402);
    expect(((await res.json()) as { type: string }).type).toContain('quota-exceeded');
  });

  it('never charges twice when the same photo is uploaded in parallel', async () => {
    const { token } = await h.register();
    const results = await Promise.all(Array.from({ length: 8 }, () => h.upload(token, photo(999))));
    const ids = new Set(await Promise.all(results.map(async (r) => ((await r.json()) as { id: string }).id)));
    expect(ids.size).toBe(1);
    const me = (await (await h.app.request('/v1/me', { headers: auth(token) })).json()) as { scansUsed: number };
    expect(me.scansUsed).toBe(1);
  });

  it('refuses non-images and other users receipts', async () => {
    const a = await h.register();
    const b = await h.register();
    expect((await h.upload(a.token, photo(5), 'text/plain')).status).toBe(415);

    const up = (await (await h.upload(a.token, photo(6))).json()) as { id: string };
    expect((await h.app.request(`/v1/receipts/${up.id}`, { headers: auth(b.token) })).status).toBe(404);
    expect((await h.app.request(`/v1/receipts/${up.id}`, { headers: auth(a.token) })).status).toBe(200);
  });

  it('answers 304 when the receipt has not changed', async () => {
    const { token } = await h.register();
    const up = (await (await h.upload(token, photo(7))).json()) as { id: string };
    const first = await h.app.request(`/v1/receipts/${up.id}`, { headers: auth(token) });
    const etag = first.headers.get('etag')!;
    const second = await h.app.request(`/v1/receipts/${up.id}`, { headers: { ...auth(token), 'if-none-match': etag } });
    expect(second.status).toBe(304);
  });
});

describe('sync', () => {
  it('pushes budgets, keeps the newest write, and pulls changes after a cursor', async () => {
    const { token } = await h.register();
    const device = crypto.randomUUID();
    const id = crypto.randomUUID();
    const push = (limitMinor: number, updatedAt: number) =>
      h.app.request('/v1/sync', {
        method: 'POST',
        headers: { ...auth(token), 'content-type': 'application/json' },
        body: JSON.stringify({
          deviceId: device,
          budgets: [{ id, category: 'dining', limitMinor, currency: 'EUR', updatedAt, deleted: false }],
        }),
      });

    const now = Date.now();
    expect(((await (await push(30_000, now)).json()) as { applied: number }).applied).toBe(1);
    expect(((await (await push(10_000, now - 1000)).json()) as { applied: number }).applied).toBe(0); // older write loses
    expect(((await (await push(30_000, now)).json()) as { applied: number }).applied).toBe(0); // replay is a no-op

    const pull = (await (await h.app.request('/v1/sync?cursor=0', { headers: auth(token) })).json()) as {
      cursor: string;
      budgets: { limitMinor: number }[];
    };
    expect(pull.budgets).toHaveLength(1);
    expect(pull.budgets[0]!.limitMinor).toBe(30_000);

    const empty = (await (await h.app.request(`/v1/sync?cursor=${pull.cursor}`, { headers: auth(token) })).json()) as {
      budgets: unknown[];
    };
    expect(empty.budgets).toHaveLength(0);
  });

  it('clamps device clocks running ahead so a bad clock cannot win forever', async () => {
    const { token } = await h.register();
    const id = crypto.randomUUID();
    await h.app.request('/v1/sync', {
      method: 'POST',
      headers: { ...auth(token), 'content-type': 'application/json' },
      body: JSON.stringify({
        deviceId: crypto.randomUUID(),
        budgets: [{ id, category: 'transport', limitMinor: 1, currency: 'EUR', updatedAt: Date.now() + 365 * 86_400_000, deleted: false }],
      }),
    });
    const pull = (await (await h.app.request('/v1/sync?cursor=0', { headers: auth(token) })).json()) as {
      budgets: { updatedAt: number }[];
    };
    expect(pull.budgets[0]!.updatedAt).toBeLessThan(Date.now() + 6 * 60_000);
  });
});

describe('RevenueCat webhook', () => {
  const send = (body: unknown, secret = 'rc-test-secret-123456') =>
    h.app.request('/v1/webhooks/revenuecat', {
      method: 'POST',
      headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('upgrades to pro, ignores redelivery, and downgrades on expiration', async () => {
    const { userId, token } = await h.register();
    const purchase = {
      event: { id: `evt-${userId}`, type: 'INITIAL_PURCHASE', app_user_id: userId, expiration_at_ms: Date.now() + 30 * 86_400_000 },
    };

    expect(((await (await send(purchase)).json()) as { result: string }).result).toBe('applied');
    expect(((await (await send(purchase)).json()) as { result: string }).result).toBe('duplicate');
    let me = (await (await h.app.request('/v1/me', { headers: auth(token) })).json()) as { plan: string; scansLimit: number };
    expect(me).toMatchObject({ plan: 'pro', scansLimit: 300 });

    await send({ event: { id: `exp-${userId}`, type: 'EXPIRATION', app_user_id: userId } });
    me = (await (await h.app.request('/v1/me', { headers: auth(token) })).json()) as { plan: string; scansLimit: number };
    expect(me.plan).toBe('free');
  });

  it('rejects a wrong secret', async () => {
    expect((await send({ event: { id: 'x', type: 'RENEWAL', app_user_id: crypto.randomUUID() } }, 'wrong')).status).toBe(401);
  });
});

describe('operations', () => {
  it('serves health, readiness, metrics and the OpenAPI document', async () => {
    expect((await h.app.request('/healthz')).status).toBe(200);
    expect((await h.app.request('/readyz')).status).toBe(200);
    expect(await (await h.app.request('/metrics')).text()).toContain('receipts_http_request_duration_seconds');
    const doc = (await (await h.app.request('/openapi.json')).json()) as { paths: Record<string, unknown> };
    expect(Object.keys(doc.paths)).toEqual(expect.arrayContaining(['/v1/receipts', '/v1/receipts/{id}', '/v1/sync', '/v1/me']));
  });
});
