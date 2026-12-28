import * as Sentry from '@sentry/react';

export const SENTRY_DSN = import.meta.env.VITE_SENTRY_DSN?.trim() || '';
export const isSentryConfigured = SENTRY_DSN.length > 0;

export function initWebSentry(): void {
  if (!isSentryConfigured) {
    return;
  }

  Sentry.init({
    dsn: SENTRY_DSN,
    environment: import.meta.env.MODE,
    tracesSampleRate: import.meta.env.PROD ? 0.1 : 1.0,
  });
}

export { Sentry };
