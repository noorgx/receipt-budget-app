import { DefaultAzureCredential } from '@azure/identity';
import { BlobServiceClient } from '@azure/storage-blob';
import { Redis } from 'ioredis';
import { ClaudeExtractor } from './adapters/claude-extractor';
import { FakeExtractor } from './adapters/fake-extractor';
import { AzureImageStore, LocalImageStore } from './adapters/image-store';
import { AccountService } from './app/accounts';
import { ReceiptService } from './app/receipts';
import { SyncService } from './app/sync';
import type { Config } from './config';
import { connect } from './db/client';
import { logger } from './log';
import type { ImageStore, ReceiptExtractor } from './ports';
import { makeQueues } from './queue/queue';

/** Wires adapters from config. Tests build the same graph with their own pieces. */
export const wire = (cfg: Config, overrides: { extractor?: ReceiptExtractor; images?: ImageStore } = {}) => {
  const { sql, db } = connect(cfg.DATABASE_URL);
  const redis = new Redis(cfg.REDIS_URL, { maxRetriesPerRequest: null, enableReadyCheck: true });
  const queues = makeQueues(redis);

  const images =
    overrides.images ??
    (cfg.BLOB_DRIVER === 'azure'
      ? new AzureImageStore(
          cfg.AZURE_STORAGE_CONNECTION_STRING
            ? BlobServiceClient.fromConnectionString(cfg.AZURE_STORAGE_CONNECTION_STRING)
            : new BlobServiceClient(cfg.AZURE_STORAGE_ACCOUNT_URL ?? '', new DefaultAzureCredential()),
          cfg.BLOB_CONTAINER,
        )
      : new LocalImageStore(cfg.BLOB_LOCAL_DIR));

  const extractor =
    overrides.extractor ??
    (cfg.EXTRACTOR === 'claude'
      ? new ClaudeExtractor({ model: cfg.ANTHROPIC_MODEL, effort: cfg.ANTHROPIC_EFFORT })
      : new FakeExtractor(300));

  const receipts = new ReceiptService(db, images, async (id) => {
    await queues.extract.add('extract', { receiptId: id }, { jobId: id }); // jobId dedupes double enqueue
  });

  return {
    cfg,
    sql,
    db,
    redis,
    queues,
    images,
    extractor,
    receipts,
    sync: new SyncService(db, receipts),
    accounts: new AccountService(db, cfg.JWT_SECRET),
    log: logger,
    close: async () => {
      await queues.extract.close();
      await queues.dlq.close();
      redis.disconnect();
      await sql.end({ timeout: 5 });
    },
  };
};
