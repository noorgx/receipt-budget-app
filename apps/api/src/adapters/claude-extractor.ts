import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { ModelReceipt } from '@receipts/contracts';
import { type ExtractedReceipt, isCategory, parseAmount } from '@receipts/core';
import { type ExtractionResult, type ImageMedia, PermanentError, type ReceiptExtractor, RetryableError } from '../ports';

// Stable across requests so the system prompt can be cached; dates and images go in the user turn.
const SYSTEM = `You read photos of shop receipts and return their contents.

Rules:
- Copy amounts exactly as printed (keep the decimal separator the receipt uses). Do not compute or round.
- One line per purchased item. Skip subtotal, tax summary, payment method, change and loyalty lines.
- A discount printed under an item belongs to that item: report the line total after the discount.
- Pick the closest category for each item. Use "other" when nothing fits.
- If the photo is not a receipt, or too blurry to read the total, set is_receipt to false and leave the other fields empty.`;

export type ClaudeExtractorOptions = {
  client?: Anthropic;
  model: string;
  effort: 'low' | 'medium' | 'high';
};

/**
 * Claude vision with structured outputs. Server-side refusal fallback is on
 * ("default" routing) so a safety decline is retried on the recommended model.
 * Amounts arrive as printed strings and are converted to cents here.
 */
export class ClaudeExtractor implements ReceiptExtractor {
  private readonly client: Anthropic;

  constructor(private readonly opts: ClaudeExtractorOptions) {
    // SDK default: 2 retries with backoff on 429/5xx/connection errors. The queue retries on top.
    this.client = opts.client ?? new Anthropic({ timeout: 60_000 });
  }

  async extract(image: Buffer, media: ImageMedia, today: string): Promise<ExtractionResult> {
    const response = await this.client.beta.messages
      .create({
        model: this.opts.model,
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
        output_config: { effort: this.opts.effort, format: zodOutputFormat(ModelReceipt) },
        messages: [
          {
            role: 'user',
            content: [
              { type: 'image', source: { type: 'base64', media_type: media, data: image.toString('base64') } },
              { type: 'text', text: `Today is ${today}. Read this receipt.` },
            ],
          },
        ],
      })
      .catch((err: unknown) => {
        throw classify(err);
      });

    const usage = { inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens, model: response.model };

    if (response.stop_reason === 'refusal') {
      throw new PermanentError(`refused (${response.stop_details?.category ?? 'unknown'})`);
    }
    if (response.stop_reason === 'max_tokens') {
      throw new PermanentError('output cut off at max_tokens');
    }

    const text = response.content.find((b) => b.type === 'text');
    if (text?.type !== 'text') throw new PermanentError('no text block in response');

    // Validate again in code: the schema is the contract, whatever produced the JSON.
    const parsed = ModelReceipt.safeParse(JSON.parse(text.text));
    if (!parsed.success) throw new PermanentError(`invalid extraction: ${parsed.error.message.slice(0, 200)}`);
    if (!parsed.data.is_receipt) return { kind: 'not_a_receipt', ...usage };

    return { kind: 'receipt', receipt: toReceipt(parsed.data), ...usage };
  }
}

export const toReceipt = (m: ModelReceipt): ExtractedReceipt => ({
  merchant: m.merchant.trim().slice(0, 120),
  purchasedOn: m.purchased_on,
  currency: m.currency.toUpperCase().slice(0, 3),
  taxMinor: parseAmount(m.tax || '0'),
  totalMinor: parseAmount(m.total),
  lines: m.lines.map((l) => ({
    name: l.name.trim().slice(0, 120),
    quantity: l.quantity,
    unitPriceMinor: parseAmount(l.unit_price),
    totalMinor: parseAmount(l.line_total),
    category: isCategory(l.category) ? l.category : 'other',
  })),
});

/** Most specific first: what a retry can fix vs what it cannot. */
const classify = (err: unknown): Error => {
  if (err instanceof Anthropic.RateLimitError) return new RetryableError('rate limited');
  if (err instanceof Anthropic.InternalServerError) return new RetryableError(`upstream ${err.status}`);
  if (err instanceof Anthropic.APIConnectionError) return new RetryableError('connection error');
  if (err instanceof Anthropic.AuthenticationError) return new RetryableError('auth failed (check the key)');
  if (err instanceof Anthropic.BadRequestError) return new PermanentError(`bad request: ${err.message.slice(0, 200)}`);
  if (err instanceof Anthropic.APIError)
    return err.status && err.status >= 500 ? new RetryableError(`upstream ${err.status}`) : new PermanentError(err.message.slice(0, 200));
  return err instanceof Error ? err : new Error(String(err));
};
