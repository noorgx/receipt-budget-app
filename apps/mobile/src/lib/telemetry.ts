import * as Sentry from '@sentry/react-native';
import * as Updates from 'expo-updates';
import { config } from './config';

/** Crash and error reports. Off when no DSN is set (local runs, tests). */
export const initTelemetry = () => {
  if (!config.sentryDsn) return false;
  Sentry.init({
    dsn: config.sentryDsn,
    tracesSampleRate: 0.2,
    sendDefaultPii: false,
    environment: Updates.channel ?? 'development',
    dist: Updates.updateId ?? undefined,
  });
  return true;
};

export const captureError = (err: unknown, context?: Record<string, unknown>) => {
  if (config.sentryDsn) Sentry.captureException(err, { extra: context });
  else console.warn(err, context);
};
