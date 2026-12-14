import { Counter, collectDefaultMetrics, Histogram, Registry } from 'prom-client';

export const registry = new Registry();
collectDefaultMetrics({ register: registry, prefix: 'receipts_' });

export const httpDuration = new Histogram({
  name: 'receipts_http_request_duration_seconds',
  help: 'HTTP request duration',
  labelNames: ['method', 'route', 'status'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5],
  registers: [registry],
});

export const extractionDuration = new Histogram({
  name: 'receipts_extraction_duration_seconds',
  help: 'Model extraction time per receipt',
  buckets: [0.5, 1, 2, 4, 8, 15, 30, 60],
  registers: [registry],
});

export const extractionOutcome = new Counter({
  name: 'receipts_extraction_outcome_total',
  help: 'Extraction results by outcome',
  labelNames: ['outcome'],
  registers: [registry],
});

export const tokensUsed = new Counter({
  name: 'receipts_model_tokens_total',
  help: 'Model tokens used',
  labelNames: ['kind'],
  registers: [registry],
});
