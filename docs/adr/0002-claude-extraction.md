# 2. Receipt extraction with Claude vision and structured outputs

Date: 2026-12-14. Status: accepted.

## Decision

- Model `claude-opus-5-5` (configurable, `ANTHROPIC_MODEL`), effort `medium` (its default, set explicitly; `ANTHROPIC_EFFORT`).
- Structured outputs: `output_config.format` from the zod schema `ModelReceipt` (`zodOutputFormat`). The worker validates the JSON again with the same schema before using it.
- The model copies amounts as printed ("1.234,56"); `parseAmount` turns them into integer cents. No float touches money, and the model does no arithmetic.
- `reviewReasons` checks the result: lines plus tax against the total (tax on top or included), quantity times price per line, empty receipts, future dates. Anything off is saved as `needs_review` and the app asks the user to check it.
- Server-side refusal fallback is on (`fallbacks: "default"`, beta `server-side-fallback-2026-07-01`): a safety decline is retried on the recommended model in the same call. A final refusal is a permanent error.
- The fixed system prompt is cached (`cache_control`), images and dates go in the user turn.
- Error handling: 429, 5xx, 529 and connection errors are retryable (the SDK retries twice, the queue up to 6 tries with jittered backoff); 400, refusal and invalid JSON fail at once.

## Why not OCR + rules

OCR text loses the layout that tells an item line from a subtotal; per-shop rules do not scale. The model reads the layout, the code checks the numbers.

## Cost control

Photos are resized on the phone (1600 px, JPEG 0.7). Free plan 10 scans a month, Pro 300 (fair use); the same photo twice is one scan. Tokens per receipt are stored on every row (`input_tokens`, `output_tokens`) and exported as a metric. `scripts/eval-extraction.ts` measures accuracy and tokens on a labelled set before any model or effort change.

Sources: Claude API docs (structured outputs, vision, refusals and fallback), Anthropic TypeScript SDK.
