// Writes contracts/openapi.json from the route definitions. CI fails if it differs from the committed file.
import { writeFileSync } from 'node:fs';
import { type AppDeps, buildApp } from '../src/http/app';
import { logger } from '../src/log';

const unused = new Proxy(
  {},
  {
    get: () => () => {
      throw new Error('not used during export');
    },
  },
);
const app = buildApp({
  accounts: unused,
  receipts: unused,
  sync: unused,
  redis: unused,
  log: logger,
  jwtSecret: 'x'.repeat(32),
  webhookSecret: 'x'.repeat(16),
  ratePerMinute: 1,
  uploadsPerMinute: 1,
  maxUploadBytes: 1,
  ready: async () => {},
} as unknown as AppDeps);

const res = await app.request('/openapi.json');
const doc = await res.json();
writeFileSync(new URL('../../../contracts/openapi.json', import.meta.url), `${JSON.stringify(doc, null, 2)}\n`);
console.log(`wrote contracts/openapi.json (${Object.keys((doc as { paths: object }).paths).length} paths)`);
