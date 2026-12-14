// Extraction accuracy on labelled receipts with the real model. Costs tokens: run on purpose, not in CI.
//   ANTHROPIC_API_KEY=... npx tsx scripts/eval-extraction.ts ../../evals/receipts
// Each case: <name>.jpg plus <name>.json with {"merchant","purchasedOn","currency","totalMinor","lineCount"}.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ClaudeExtractor } from '../src/adapters/claude-extractor';

type Label = { merchant: string; purchasedOn: string; currency: string; totalMinor: number; lineCount: number };

const dir = process.argv[2] ?? '../../evals/receipts';
const cases = readdirSync(dir).filter((f) => f.endsWith('.jpg'));
if (cases.length === 0) {
  console.log(`no .jpg cases in ${dir}; see evals/receipts/README.md`);
  process.exit(0);
}

const ex = new ClaudeExtractor({
  model: process.env.ANTHROPIC_MODEL ?? 'claude-opus-5-5',
  effort: (process.env.ANTHROPIC_EFFORT as 'medium') ?? 'medium',
});
const score = { total: 0, totalOk: 0, dateOk: 0, currencyOk: 0, linesOk: 0, inputTokens: 0, outputTokens: 0 };

for (const file of cases) {
  const label = JSON.parse(readFileSync(join(dir, file.replace(/\.jpg$/, '.json')), 'utf8')) as Label;
  const out = await ex.extract(readFileSync(join(dir, file)), 'image/jpeg', new Date().toISOString().slice(0, 10));
  score.total++;
  score.inputTokens += out.inputTokens;
  score.outputTokens += out.outputTokens;
  if (out.kind !== 'receipt') {
    console.log(`${file}: not a receipt`);
    continue;
  }
  const r = out.receipt;
  const ok = {
    total: r.totalMinor === label.totalMinor,
    date: r.purchasedOn === label.purchasedOn,
    currency: r.currency === label.currency,
    lines: r.lines.length === label.lineCount,
  };
  score.totalOk += +ok.total;
  score.dateOk += +ok.date;
  score.currencyOk += +ok.currency;
  score.linesOk += +ok.lines;
  console.log(
    `${file}: total ${ok.total ? 'ok' : `${r.totalMinor} != ${label.totalMinor}`} date ${ok.date ? 'ok' : r.purchasedOn} lines ${r.lines.length}/${label.lineCount}`,
  );
}

const pct = (n: number) => `${((100 * n) / score.total).toFixed(1)}%`;
console.log(
  `\n${score.total} receipts: total ${pct(score.totalOk)}, date ${pct(score.dateOk)}, currency ${pct(score.currencyOk)}, line count ${pct(score.linesOk)}`,
);
console.log(
  `tokens: ${score.inputTokens} in, ${score.outputTokens} out (${Math.round(score.inputTokens / score.total)} / ${Math.round(score.outputTokens / score.total)} per receipt)`,
);
