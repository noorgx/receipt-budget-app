import type { ExtractedReceipt } from '@receipts/core';
import type { ExtractionResult, ReceiptExtractor } from '../ports';

/**
 * Deterministic stand-in for local runs, tests and load tests: no tokens spent.
 * The receipt is derived from the image hash so the same photo gives the same result.
 */
export class FakeExtractor implements ReceiptExtractor {
  constructor(private readonly delayMs = 0) {}

  async extract(image: Buffer, _media: string, today: string): Promise<ExtractionResult> {
    if (this.delayMs) await new Promise((r) => setTimeout(r, this.delayMs));
    if (image.length < 64) return { kind: 'not_a_receipt', model: 'fake', inputTokens: 0, outputTokens: 0 };
    const seed = image.readUInt32BE(image.length - 4);
    const milk = 100 + (seed % 300);
    const bread = 150 + (seed % 200);
    const receipt: ExtractedReceipt = {
      merchant: ['Corner Market', 'City Pharmacy', 'Fuel Stop'][seed % 3] ?? 'Shop',
      purchasedOn: today,
      currency: 'EUR',
      taxMinor: 0,
      totalMinor: milk * 2 + bread,
      lines: [
        { name: 'Milk 1 L', quantity: 2, unitPriceMinor: milk, totalMinor: milk * 2, category: 'groceries' },
        { name: 'Bread', quantity: 1, unitPriceMinor: bread, totalMinor: bread, category: 'groceries' },
      ],
    };
    return { kind: 'receipt', receipt, model: 'fake', inputTokens: 0, outputTokens: 0 };
  }
}
