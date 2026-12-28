import { ClerkProvider } from '@clerk/clerk-react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { CLERK_PUBLISHABLE_KEY, isClerkConfigured } from '@/lib/clerk';
import { initWebSentry, isSentryConfigured, Sentry } from '@/lib/sentry';
import { router } from '@/router';
import '@/styles/globals.css';

initWebSentry();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: false,
    },
  },
});

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element #root not found');
}

function ErrorFallback() {
  return (
    <div
      dir="rtl"
      className="flex min-h-screen items-center justify-center bg-background p-6 text-foreground"
    >
      <div className="max-w-md space-y-3 rounded-xl border border-border bg-card p-6 text-center shadow-sm">
        <h1 className="text-lg font-bold">حدث خطأ غير متوقع</h1>
        <p className="text-sm text-muted-foreground">
          تم تسجيل المشكلة تلقائياً. يرجى تحديث الصفحة والمحاولة مرة أخرى.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex h-10 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
        >
          تحديث الصفحة
        </button>
      </div>
    </div>
  );
}

const appContent = (
  <QueryClientProvider client={queryClient}>
    <RouterProvider router={router} />
  </QueryClientProvider>
);

const wrappedContent = isClerkConfigured ? (
  <ClerkProvider publishableKey={CLERK_PUBLISHABLE_KEY} afterSignOutUrl="/sign-in">
    {appContent}
  </ClerkProvider>
) : (
  appContent
);

createRoot(rootElement).render(
  <StrictMode>
    {isSentryConfigured ? (
      <Sentry.ErrorBoundary fallback={<ErrorFallback />}>
        {wrappedContent}
      </Sentry.ErrorBoundary>
    ) : (
      wrappedContent
    )}
  </StrictMode>,
);
