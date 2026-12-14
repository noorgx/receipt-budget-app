import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import { ClaudeExtractor } from '../src/adapters/claude-extractor';
import { PermanentError, RetryableError } from '../src/ports';

type Captured = { url: string; headers: Headers; body: Record<string, unknown> };

const message = (over: Record<string, unknown>) => ({
  id: 'msg_1',
  type: 'message',
  role: 'assistant',
  model: 'claude-opus-5-5',
  stop_reason: 'end_turn',
  stop_sequence: null,
  usage: { input_tokens: 1800, output_tokens: 240 },
  content: [],
  ...over,
});

const extractorWith = (status: number, body: unknown, captured: Captured[] = []) =>
  new ClaudeExtractor({
    model: 'claude-opus-5-5',
    effort: 'medium',
    client: new Anthropic({
      apiKey: 'test',
      maxRetries: 0,
      fetch: async (url, init) => {
        captured.push({ url: String(url), headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)) });
        return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'request-id': 'req_1' } });
      },
    }),
  });

const printed = {
  is_receipt: true,
  merchant: 'Corner Market ',
  purchased_on: '2026-12-10',
  currency: 'eur',
  lines: [
    { name: 'Milk', quantity: 2, unit_price: '1,25', line_total: '2,50', category: 'groceries' },
    { name: 'AA batteries', quantity: 1, unit_price: '4,00', line_total: '4,00', category: 'electronics' },
  ],
  tax: '0,42',
  total: '6,50',
};

describe('ClaudeExtractor', () => {
  it('sends the image with structured output, effort and refusal fallback', async () => {
    const captured: Captured[] = [];
    const ex = extractorWith(200, message({ content: [{ type: 'text', text: JSON.stringify(printed) }] }), captured);
    await ex.extract(Buffer.from('fake-jpeg'), 'image/jpeg', '2026-12-14');

    const req = captured[0]!;
    expect(req.url).toContain('/v1/messages');
    expect(req.headers.get('anthropic-beta')).toContain('server-side-fallback-2026-07-01');
    expect(req.body).toMatchObject({
      model: 'claude-opus-5-5',
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema' } },
    });
    const content = (req.body.messages as { content: { type: string; source?: { data: string } }[] }[])[0]!.content;
    expect(content[0]).toMatchObject({
      type: 'image',
      source: { type: 'base64', media_type: 'image/jpeg', data: Buffer.from('fake-jpeg').toString('base64') },
    });
    expect((req.body.system as { cache_control?: unknown }[])[0]!.cache_control).toEqual({ type: 'ephemeral' });
  });

  it('converts printed amounts to cents without floats', async () => {
    const ex = extractorWith(200, message({ content: [{ type: 'text', text: JSON.stringify(printed) }] }));
    const out = await ex.extract(Buffer.from('x'), 'image/jpeg', '2026-12-14');
    expect(out.kind).toBe('receipt');
    if (out.kind !== 'receipt') return;
    expect(out.receipt).toMatchObject({ merchant: 'Corner Market', currency: 'EUR', totalMinor: 650, taxMinor: 42 });
    expect(out.receipt.lines.map((l) => l.totalMinor)).toEqual([250, 400]);
    expect(out.inputTokens).toBe(1800);
  });

  it('returns not_a_receipt when the model says so', async () => {
    const ex = extractorWith(
      200,
      message({ content: [{ type: 'text', text: JSON.stringify({ ...printed, is_receipt: false, lines: [] }) }] }),
    );
    expect((await ex.extract(Buffer.from('x'), 'image/jpeg', '2026-12-14')).kind).toBe('not_a_receipt');
  });

  it('treats a refusal and invalid JSON as permanent', async () => {
    const refusal = extractorWith(
      200,
      message({ stop_reason: 'refusal', stop_details: { type: 'refusal', category: null, explanation: 'x' }, content: [] }),
    );
    await expect(refusal.extract(Buffer.from('x'), 'image/jpeg', '2026-12-14')).rejects.toBeInstanceOf(PermanentError);
    const bad = extractorWith(200, message({ content: [{ type: 'text', text: JSON.stringify({ merchant: 1 }) }] }));
    await expect(bad.extract(Buffer.from('x'), 'image/jpeg', '2026-12-14')).rejects.toBeInstanceOf(PermanentError);
  });

  it('classifies 429 and 5xx as retryable, 400 as permanent', async () => {
    const err = (_status: number) => ({ type: 'error', error: { type: 'x', message: 'boom' } });
    await expect(extractorWith(429, err(429)).extract(Buffer.from('x'), 'image/jpeg', '2026-12-14')).rejects.toBeInstanceOf(RetryableError);
    await expect(extractorWith(529, err(529)).extract(Buffer.from('x'), 'image/jpeg', '2026-12-14')).rejects.toBeInstanceOf(RetryableError);
    await expect(extractorWith(400, err(400)).extract(Buffer.from('x'), 'image/jpeg', '2026-12-14')).rejects.toBeInstanceOf(PermanentError);
  });
});
