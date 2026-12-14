import { serve } from '@hono/node-server';
import { loadConfig } from './config';
import { wire } from './container';
import { buildApp } from './http/app';

const cfg = loadConfig();
const c = wire(cfg);

const app = buildApp({
  accounts: c.accounts,
  receipts: c.receipts,
  sync: c.sync,
  redis: c.redis,
  log: c.log,
  jwtSecret: cfg.JWT_SECRET,
  webhookSecret: cfg.REVENUECAT_WEBHOOK_SECRET,
  metricsToken: cfg.METRICS_TOKEN,
  corsOrigins: cfg.CORS_ORIGINS.split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  ratePerMinute: cfg.RATE_LIMIT_PER_MINUTE,
  uploadsPerMinute: cfg.UPLOADS_PER_MINUTE,
  maxUploadBytes: cfg.MAX_UPLOAD_BYTES,
  ready: async () => {
    await c.sql`select 1`;
    await c.redis.ping();
  },
});

const server = serve({ fetch: app.fetch, port: cfg.PORT }, (info) => c.log.info({ port: info.port }, 'api.listening'));

// Graceful shutdown: stop accepting, finish in-flight requests, close pools.
for (const sig of ['SIGTERM', 'SIGINT'] as const) {
  process.on(sig, () => {
    c.log.info({ sig }, 'api.shutdown');
    server.close(async () => {
      await c.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 25_000).unref();
  });
}
