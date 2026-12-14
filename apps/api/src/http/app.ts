import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import { DeviceToken, Me, Problem, ReceiptDto, RegisterDevice, SyncAck, SyncPull, SyncPush, UploadAccepted } from '@receipts/contracts';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { etag } from 'hono/etag';
import type { Redis } from 'ioredis';
import type { AccountService } from '../app/accounts';
import { AppError, tooLarge, unsupportedMedia } from '../app/errors';
import type { ReceiptService } from '../app/receipts';
import type { SyncService } from '../app/sync';
import type { Logger } from '../log';
import { registry } from '../metrics';
import type { ImageMedia } from '../ports';
import { auth, rateLimit, requestId, type Vars } from './middleware';
import { problem } from './problem';

export type AppDeps = {
  accounts: AccountService;
  receipts: ReceiptService;
  sync: SyncService;
  redis: Redis;
  log: Logger;
  jwtSecret: string;
  webhookSecret: string;
  metricsToken?: string | undefined;
  corsOrigins?: string[];
  ratePerMinute: number;
  uploadsPerMinute: number;
  maxUploadBytes: number;
  ready: () => Promise<void>;
};

const problemResponse = (description: string) => ({ description, content: { 'application/problem+json': { schema: Problem } } });
const bearer = [{ bearer: [] }];
const MEDIA: Record<string, ImageMedia> = { 'image/jpeg': 'image/jpeg', 'image/png': 'image/png', 'image/webp': 'image/webp' };

export const buildApp = (d: AppDeps) => {
  const app = new OpenAPIHono<{ Variables: Vars }>({
    defaultHook: (result, c) => {
      if (!result.success) {
        return problem(c, 422, 'validation', 'Invalid request', 'See errors.', { errors: z.treeifyError(result.error) });
      }
    },
  });

  app.use('*', requestId(d.log));
  if (d.corsOrigins?.length)
    app.use(
      '/v1/*',
      cors({
        origin: d.corsOrigins,
        allowHeaders: ['authorization', 'content-type'],
        exposeHeaders: ['etag', 'x-request-id', 'retry-after'],
      }),
    );
  app.openAPIRegistry.registerComponent('securitySchemes', 'bearer', { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' });

  app.onError((err, c) => {
    if (err instanceof AppError) return problem(c, err.status, err.type, err.title, err.message === err.title ? undefined : err.message);
    d.log.error({ err, requestId: c.get('requestId') }, 'unhandled');
    return problem(c, 500, 'server-error', 'Something went wrong', 'Quote the requestId if you contact support.');
  });
  app.notFound((c) => problem(c, 404, 'not-found', 'Not found'));

  /* ---------- operational ---------- */
  app.get('/healthz', (c) => c.json({ status: 'ok' }));
  app.get('/readyz', async (c) => {
    try {
      await d.ready();
      return c.json({ status: 'ready' });
    } catch (err) {
      return problem(c, 503, 'not-ready', 'Dependencies unavailable', (err as Error).message);
    }
  });
  app.get('/metrics', async (c) => {
    if (d.metricsToken && c.req.header('authorization') !== `Bearer ${d.metricsToken}`)
      return problem(c, 401, 'unauthenticated', 'Metrics token required');
    return c.text(await registry.metrics(), 200, { 'content-type': registry.contentType });
  });

  /* ---------- devices ---------- */
  app.openapi(
    createRoute({
      method: 'post',
      path: '/v1/devices',
      summary: 'Register an installation and get a token',
      description: 'Anonymous account per installation. Calling again with the same installationId returns the same user.',
      request: { body: { content: { 'application/json': { schema: RegisterDevice } }, required: true } },
      responses: {
        200: { description: 'Token', content: { 'application/json': { schema: DeviceToken } } },
        422: problemResponse('Invalid body'),
      },
    }),
    async (c) => {
      const body = c.req.valid('json');
      return c.json(await d.accounts.register(body.installationId, body.platform), 200);
    },
  );

  /* ---------- authenticated ---------- */
  app.use('/v1/me', auth(d.jwtSecret), rateLimit(d.redis, 'api', d.ratePerMinute, d.log));
  app.use('/v1/receipts/*', auth(d.jwtSecret), rateLimit(d.redis, 'api', d.ratePerMinute, d.log));
  app.use('/v1/receipts', auth(d.jwtSecret), rateLimit(d.redis, 'upload', d.uploadsPerMinute, d.log));
  app.use('/v1/sync', auth(d.jwtSecret), rateLimit(d.redis, 'api', d.ratePerMinute, d.log));

  app.openapi(
    createRoute({
      method: 'get',
      path: '/v1/me',
      summary: 'Plan and scans used this month',
      security: bearer,
      responses: {
        200: { description: 'Usage', content: { 'application/json': { schema: Me } } },
        401: problemResponse('No or bad token'),
      },
    }),
    async (c) => {
      const u = await d.receipts.usageFor(c.get('userId'));
      return c.json({ userId: c.get('userId'), plan: u.plan, scansUsed: u.used, scansLimit: u.limit, period: u.period }, 200);
    },
  );

  app.post(
    '/v1/receipts',
    bodyLimit({
      maxSize: d.maxUploadBytes,
      onError: () => {
        throw tooLarge(d.maxUploadBytes);
      },
    }),
  );
  app.openapi(
    createRoute({
      method: 'post',
      path: '/v1/receipts',
      summary: 'Upload a receipt photo',
      description:
        'multipart/form-data with field `image` (JPEG, PNG or WebP, max 6 MB). Charges one scan and queues extraction (202). ' +
        'The same photo again returns the first receipt with duplicate=true and charges nothing (200).',
      security: bearer,
      request: {
        body: {
          required: true,
          content: { 'multipart/form-data': { schema: z.object({ image: z.any().openapi({ type: 'string', format: 'binary' }) }) } },
        },
      },
      responses: {
        200: { description: 'Duplicate photo', content: { 'application/json': { schema: UploadAccepted } } },
        202: { description: 'Queued', content: { 'application/json': { schema: UploadAccepted } } },
        402: problemResponse('Monthly scan limit reached'),
        413: problemResponse('Too large'),
        415: problemResponse('Not an image'),
        429: problemResponse('Rate limited'),
      },
    }),
    async (c) => {
      const form = c.req.valid('form');
      const file = form.image as unknown;
      if (!(file instanceof File)) throw unsupportedMedia();
      const media = MEDIA[file.type];
      if (!media) throw unsupportedMedia();
      const result = await d.receipts.upload(c.get('userId'), Buffer.from(await file.arrayBuffer()), media);
      return c.json(result, result.duplicate ? 200 : 202);
    },
  );

  app.get('/v1/receipts/:id', etag());
  app.openapi(
    createRoute({
      method: 'get',
      path: '/v1/receipts/{id}',
      summary: 'Get a receipt and its extraction status',
      description: 'Poll until status is done, needs_review or failed. Supports If-None-Match (ETag).',
      security: bearer,
      request: { params: z.object({ id: z.string().uuid() }) },
      responses: {
        200: { description: 'Receipt', content: { 'application/json': { schema: ReceiptDto } } },
        404: problemResponse('Not found'),
      },
    }),
    async (c) => c.json(await d.receipts.get(c.get('userId'), c.req.valid('param').id), 200),
  );

  app.openapi(
    createRoute({
      method: 'post',
      path: '/v1/sync',
      summary: 'Push local changes (budgets, receipt edits)',
      description: 'Last write wins per row by updatedAt. Replaying the same push changes nothing.',
      security: bearer,
      request: { body: { content: { 'application/json': { schema: SyncPush } }, required: true } },
      responses: { 200: { description: 'Applied', content: { 'application/json': { schema: SyncAck } } } },
    }),
    async (c) => {
      const body = c.req.valid('json');
      return c.json(await d.sync.push(c.get('userId'), body.deviceId, body.budgets, body.receiptEdits), 200);
    },
  );

  app.openapi(
    createRoute({
      method: 'get',
      path: '/v1/sync',
      summary: 'Pull changes since a cursor',
      security: bearer,
      request: { query: z.object({ cursor: z.string().regex(/^\d+$/).default('0') }) },
      responses: { 200: { description: 'Changes', content: { 'application/json': { schema: SyncPull } } } },
    }),
    async (c) => c.json(await d.sync.pull(c.get('userId'), Number(c.req.valid('query').cursor)), 200),
  );

  /* ---------- webhooks ---------- */
  const RevenueCatEvent = z.object({
    api_version: z.string().optional(),
    event: z.object({
      id: z.string(),
      type: z.string(),
      app_user_id: z.string(),
      expiration_at_ms: z.number().nullable().optional(),
    }),
  });
  app.openapi(
    createRoute({
      method: 'post',
      path: '/v1/webhooks/revenuecat',
      summary: 'RevenueCat subscription events',
      description: 'Authorization header must equal the configured secret. Redelivered events are ignored.',
      request: { body: { content: { 'application/json': { schema: RevenueCatEvent } }, required: true } },
      responses: {
        200: { description: 'Handled', content: { 'application/json': { schema: z.object({ result: z.string() }) } } },
        401: problemResponse('Bad secret'),
      },
    }),
    async (c) => {
      if (c.req.header('authorization') !== `Bearer ${d.webhookSecret}`)
        return problem(c, 401, 'unauthenticated', 'Bad webhook secret') as never;
      const result = await d.accounts.applyRevenueCatEvent(c.req.valid('json').event);
      return c.json({ result }, 200);
    },
  );

  app.doc31('/openapi.json', {
    openapi: '3.1.0',
    info: {
      title: 'Receipts API',
      version: '1.0.0',
      description: 'Receipt scanning and budget sync for the mobile app. Errors are RFC 9457 problem details. Showcase project.',
    },
    servers: [{ url: '/' }],
  });

  return app;
};
