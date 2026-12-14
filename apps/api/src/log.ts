import pino from 'pino';

export const logger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  base: { service: process.env.SERVICE_NAME ?? 'receipts-api' },
  redact: ['req.headers.authorization', 'token', '*.token', 'image'],
});
export type Logger = typeof logger;
