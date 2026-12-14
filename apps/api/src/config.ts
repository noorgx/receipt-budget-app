import { z } from 'zod';

const Env = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  JWT_SECRET: z.string().min(32),
  // Extraction: "claude" in production, "fake" for local runs and load tests without spending tokens.
  EXTRACTOR: z.enum(['claude', 'fake']).default('fake'),
  ANTHROPIC_MODEL: z.string().default('claude-opus-5-5'),
  ANTHROPIC_EFFORT: z.enum(['low', 'medium', 'high']).default('medium'),
  EXTRACTION_CONCURRENCY: z.coerce.number().default(4),
  EXTRACTION_RATE_PER_MINUTE: z.coerce.number().default(120),
  BLOB_DRIVER: z.enum(['local', 'azure']).default('local'),
  BLOB_LOCAL_DIR: z.string().default('./.data/receipts'),
  AZURE_STORAGE_ACCOUNT_URL: z.string().optional(),
  AZURE_STORAGE_CONNECTION_STRING: z.string().optional(),
  BLOB_CONTAINER: z.string().default('receipts'),
  REVENUECAT_WEBHOOK_SECRET: z.string().min(16).default('dev-webhook-secret-change-me'),
  RATE_LIMIT_PER_MINUTE: z.coerce.number().default(120),
  UPLOADS_PER_MINUTE: z.coerce.number().default(12),
  MAX_UPLOAD_BYTES: z.coerce.number().default(6 * 1024 * 1024),
  // Browser origins allowed to call the API (web preview). Native apps send no Origin header.
  CORS_ORIGINS: z.string().default(''),
  METRICS_TOKEN: z.string().min(16).optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug']).default('info'),
});

export type Config = z.infer<typeof Env>;

export const loadConfig = (env: NodeJS.ProcessEnv = process.env): Config => Env.parse(env);
