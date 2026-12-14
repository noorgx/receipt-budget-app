import { eq } from 'drizzle-orm';
import { sign } from 'hono/jwt';
import { v7 as uuidv7 } from 'uuid';
import type { Db } from '../db/client';
import { devices, users, webhookEvents } from '../db/schema';

export class AccountService {
  constructor(
    private readonly db: Db,
    private readonly jwtSecret: string,
  ) {}

  /** Anonymous account per installation. Re-registering the same installation returns the same user. */
  async register(installationId: string, platform: string): Promise<{ userId: string; token: string }> {
    const found = await this.db.query.devices.findFirst({ where: eq(devices.installationId, installationId) });
    let userId = found?.userId;
    if (!userId) {
      userId = uuidv7();
      const uid = userId;
      await this.db.transaction(async (tx) => {
        await tx.insert(users).values({ id: uid });
        await tx.insert(devices).values({ installationId, userId: uid, platform }).onConflictDoNothing();
      });
      const winner = await this.db.query.devices.findFirst({ where: eq(devices.installationId, installationId) });
      userId = winner!.userId;
    }
    const now = Math.floor(Date.now() / 1000);
    const token = await sign({ sub: userId, iat: now, exp: now + 60 * 60 * 24 * 30 }, this.jwtSecret, 'HS256');
    return { userId, token };
  }

  /**
   * RevenueCat webhook. Event ids are stored first, so a redelivered event is a no-op.
   * Entitlement "pro" active until expiration_at_ms; EXPIRATION drops to free.
   */
  async applyRevenueCatEvent(event: {
    id: string;
    type: string;
    app_user_id: string;
    expiration_at_ms?: number | null;
  }): Promise<'applied' | 'duplicate' | 'ignored'> {
    const inserted = await this.db.insert(webhookEvents).values({ id: event.id, type: event.type }).onConflictDoNothing().returning();
    if (inserted.length === 0) return 'duplicate';

    const grant = ['INITIAL_PURCHASE', 'RENEWAL', 'UNCANCELLATION', 'PRODUCT_CHANGE', 'NON_RENEWING_PURCHASE'];
    const user = await this.db.query.users.findFirst({ where: eq(users.id, event.app_user_id) });
    if (!user) return 'ignored';
    if (grant.includes(event.type)) {
      await this.db
        .update(users)
        .set({ plan: 'pro', planExpiresAt: event.expiration_at_ms ? new Date(event.expiration_at_ms) : null })
        .where(eq(users.id, user.id));
      return 'applied';
    }
    if (event.type === 'EXPIRATION') {
      await this.db.update(users).set({ plan: 'free', planExpiresAt: null }).where(eq(users.id, user.id));
      return 'applied';
    }
    // CANCELLATION keeps access until expiry; BILLING_ISSUE and others change nothing here.
    return 'ignored';
  }
}
