import { loadConfig } from './config';
import { wire } from './container';
import { startWorker } from './queue/worker';

const cfg = loadConfig();
const c = wire(cfg);

const worker = startWorker({
  connection: c.redis,
  receipts: c.receipts,
  images: c.images,
  extractor: c.extractor,
  queues: c.queues,
  log: c.log,
  concurrency: cfg.EXTRACTION_CONCURRENCY,
  ratePerMinute: cfg.EXTRACTION_RATE_PER_MINUTE,
});
c.log.info({ concurrency: cfg.EXTRACTION_CONCURRENCY, extractor: cfg.EXTRACTOR }, 'worker.started');

for (const sig of ['SIGTERM', 'SIGINT'] as const) {
  process.on(sig, async () => {
    c.log.info({ sig }, 'worker.shutdown');
    await worker.close(); // waits for running jobs
    await c.close();
    process.exit(0);
  });
}
