// Moves dead extraction jobs back to the main queue after the cause is fixed.
//   REDIS_URL=... DATABASE_URL=... npx tsx scripts/replay-dlq.ts [--limit 100]

import { and, eq } from 'drizzle-orm';
import { Redis } from 'ioredis';
import { connect } from '../src/db/client';
import { receipts } from '../src/db/schema';
import { makeQueues } from '../src/queue/queue';

const limit = Number(process.argv[process.argv.indexOf('--limit') + 1] || 100);
const redis = new Redis(process.env.REDIS_URL ?? '', { maxRetriesPerRequest: null });
const { db, sql } = connect(process.env.DATABASE_URL ?? '', 2);
const q = makeQueues(redis);

const dead = await q.dlq.getJobs(['waiting', 'delayed', 'completed'], 0, limit - 1);
let moved = 0;
for (const job of dead) {
  // Put the receipt back to queued; the scan was refunded on failure, so the user is not charged twice.
  await db
    .update(receipts)
    .set({ status: 'queued', failureReason: null, updatedAt: Date.now() })
    .where(and(eq(receipts.id, job.data.receiptId), eq(receipts.status, 'failed')));
  await q.extract.add('extract', { receiptId: job.data.receiptId }, { jobId: `${job.data.receiptId}-replay-${Date.now()}` });
  await job.remove();
  moved++;
}
console.log(`replayed ${moved} jobs`);
await q.extract.close();
await q.dlq.close();
redis.disconnect();
await sql.end();
