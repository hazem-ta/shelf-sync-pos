export const CLERK_PUBLISHABLE_KEY =
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY?.trim() || '';

export const isClerkConfigured = Boolean(CLERK_PUBLISHABLE_KEY);
