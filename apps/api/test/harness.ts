import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { RedisContainer, type StartedRedisContainer } from '@testcontainers/redis';
import { FakeExtractor } from '../src/adapters/fake-extractor';
import { loadConfig } from '../src/config';
import { wire } from '../src/container';
import { runMigrations } from '../src/db/migrate';
import { buildApp } from '../src/http/app';
import type { ImageMedia, ImageStore, ReceiptExtractor } from '../src/ports';

export class MemoryImages implements ImageStore {
  readonly blobs = new Map<string, Buffer>();
  async put(key: string, data: Buffer, _media: ImageMedia) {
    this.blobs.set(key, data);
  }
  async get(key: string) {
    const b = this.blobs.get(key);
    if (!b) throw new Error(`missing ${key}`);
    return b;
  }
}

/** Real Postgres 17 and Valkey 8 in containers, the app wired as in production. */
export const startHarness = async (extractor: ReceiptExtractor = new FakeExtractor()) => {
  const pg: StartedPostgreSqlContainer = await new PostgreSqlContainer('postgres:17-alpine').start();
  const redis: StartedRedisContainer = await new RedisContainer('valkey/valkey:8-alpine').start();
  const url = pg.getConnectionUri();
  await runMigrations(url, new URL('../drizzle', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));

  const cfg = loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: url,
    REDIS_URL: redis.getConnectionUrl(),
    JWT_SECRET: 'test-secret-test-secret-test-secret-123',
    REVENUECAT_WEBHOOK_SECRET: 'rc-test-secret-123456',
    UPLOADS_PER_MINUTE: '1000',
  });
  const images = new MemoryImages();
  const c = wire(cfg, { extractor, images });
  const app = buildApp({
    accounts: c.accounts,
    receipts: c.receipts,
    sync: c.sync,
    redis: c.redis,
    log: c.log,
    jwtSecret: cfg.JWT_SECRET,
    webhookSecret: cfg.REVENUECAT_WEBHOOK_SECRET,
    ratePerMinute: 1000,
    uploadsPerMinute: 1000,
    maxUploadBytes: cfg.MAX_UPLOAD_BYTES,
    ready: async () => {
      await c.sql`select 1`;
    },
  });

  const register = async (installationId = crypto.randomUUID()) => {
    const res = await app.request('/v1/devices', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ installationId, platform: 'ios' }),
    });
    return (await res.json()) as { userId: string; token: string };
  };

  const upload = (token: string, bytes: Buffer, type = 'image/jpeg') => {
    const form = new FormData();
    form.append('image', new File([new Uint8Array(bytes)], 'r.jpg', { type }));
    return app.request('/v1/receipts', { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form });
  };

  return {
    app,
    c,
    images,
    register,
    upload,
    stop: async () => {
      await c.close();
      await redis.stop();
      await pg.stop();
    },
  };
};

/** A fake JPEG: unique bytes per seed, big enough for the fake extractor to treat as a receipt. */
export const photo = (seed: number) => {
  const b = Buffer.alloc(2048, 7);
  b.writeUInt32BE(seed, b.length - 4);
  b.writeUInt32BE(seed * 7919, 0);
  return b;
};
