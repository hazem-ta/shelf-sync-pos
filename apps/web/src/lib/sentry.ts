export const SENTRY_DSN = import.meta.env.VITE_SENTRY_DSN?.trim() || '';
export const isSentryConfigured = SENTRY_DSN.length > 0;

let sentryModule: typeof import('@sentry/react') | null = null;

export function initWebSentry(): void {
  if (!isSentryConfigured) {
    return;
  }

  void import('@sentry/react').then((Sentry) => {
    sentryModule = Sentry;
    Sentry.init({
      dsn: SENTRY_DSN,
      environment: import.meta.env.MODE,
      tracesSampleRate: import.meta.env.PROD ? 0.1 : 1.0,
    });
  });
}

export function captureWebException(error: unknown): void {
  sentryModule?.captureException(error);
}
