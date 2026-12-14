import type { MiddlewareHandler } from 'hono';
import { verify } from 'hono/jwt';
import type { Redis } from 'ioredis';
import { v7 as uuidv7 } from 'uuid';
import type { Logger } from '../log';
import { httpDuration } from '../metrics';
import { problem } from './problem';

export type Vars = { requestId: string; userId: string };

export const requestId =
  (log: Logger): MiddlewareHandler<{ Variables: Vars }> =>
  async (c, next) => {
    const incoming = c.req.header('x-request-id');
    const id = incoming && /^[\w.-]{8,128}$/.test(incoming) ? incoming : uuidv7();
    c.set('requestId', id);
    const started = performance.now();
    await next();
    c.header('x-request-id', id);
    const route = c.req.routePath ?? 'unmatched';
    httpDuration.observe({ method: c.req.method, route, status: String(c.res.status) }, (performance.now() - started) / 1000);
    if (c.res.status >= 500) log.error({ requestId: id, route, status: c.res.status }, 'request.failed');
  };

export const auth =
  (secret: string): MiddlewareHandler<{ Variables: Vars }> =>
  async (c, next) => {
    const header = c.req.header('authorization');
    if (!header?.startsWith('Bearer ')) return problem(c, 401, 'unauthenticated', 'Missing bearer token');
    try {
      const payload = await verify(header.slice(7), secret, 'HS256');
      if (typeof payload.sub !== 'string') throw new Error('no sub');
      c.set('userId', payload.sub);
    } catch {
      return problem(c, 401, 'unauthenticated', 'Invalid or expired token');
    }
    await next();
  };

/**
 * Fixed-window counter in Redis, per user and bucket. Shared across replicas.
 * If Redis is down the request goes through (fail open) and the error is logged.
 */
export const rateLimit =
  (redis: Redis, bucket: string, perMinute: number, log: Logger): MiddlewareHandler<{ Variables: Vars }> =>
  async (c, next) => {
    const who = c.get('userId') ?? c.req.header('x-forwarded-for') ?? 'anon';
    const window = Math.floor(Date.now() / 60_000);
    const key = `rl:${bucket}:${who}:${window}`;
    try {
      const [[, count]] = (await redis.multi().incr(key).expire(key, 70).exec()) as [[null, number], unknown];
      c.header('ratelimit-limit', String(perMinute));
      c.header('ratelimit-remaining', String(Math.max(0, perMinute - count)));
      if (count > perMinute) {
        c.header('retry-after', String(60 - (Math.floor(Date.now() / 1000) % 60)));
        return problem(c, 429, 'rate-limited', 'Too many requests');
      }
    } catch (err) {
      log.warn({ err: (err as Error).message }, 'ratelimit.unavailable');
    }
    await next();
  };
