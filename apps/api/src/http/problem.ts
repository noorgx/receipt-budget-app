import type { Context } from 'hono';

export const problem = (c: Context, status: number, type: string, title: string, detail?: string, extra: Record<string, unknown> = {}) =>
  c.json(
    {
      type: type === 'about:blank' ? type : `https://receipts.example/problems/${type}`,
      title,
      status,
      ...(detail ? { detail } : {}),
      instance: c.req.path,
      requestId: c.get('requestId'),
      ...extra,
    },
    status as 400,
    { 'content-type': 'application/problem+json' },
  );
