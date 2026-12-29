import { existsSync } from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

let envLoaded = false;

function loadDotenvFiles(): void {
  if (envLoaded) {
    return;
  }
  envLoaded = true;

  const candidates = [
    path.resolve(process.cwd(), '.env.local'),
    path.resolve(process.cwd(), '.env'),
    path.resolve(__dirname, '../../.env.local'),
    path.resolve(__dirname, '../../.env'),
    path.resolve(__dirname, '../../../../.env.local'),
    path.resolve(__dirname, '../../../../.env'),
  ];

  for (const envPath of candidates) {
    if (existsSync(envPath)) {
      dotenv.config({ path: envPath });
    }
  }
}

const emptyStringToUndefined = (value: unknown): unknown =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    WEB_ORIGIN: z.string().default('http://localhost:5173'),
    ENABLE_SWAGGER: z.preprocess(
      emptyStringToUndefined,
      z.enum(['true', 'false']).optional(),
    ),
    DATABASE_URL: z.preprocess(emptyStringToUndefined, z.string().optional()),
    DATABASE_URL_UNPOOLED: z.preprocess(
      emptyStringToUndefined,
      z.string().optional(),
    ),
    DATABASE_URL_APP_USER: z.preprocess(
      emptyStringToUndefined,
      z.string().optional(),
    ),
    CLERK_SECRET_KEY: z.preprocess(
      emptyStringToUndefined,
      z.string().optional(),
    ),
    CLERK_PUBLISHABLE_KEY: z.preprocess(
      emptyStringToUndefined,
      z.string().optional(),
    ),
    UPSTASH_REDIS_REST_URL: z.preprocess(
      emptyStringToUndefined,
      z.string().optional(),
    ),
    UPSTASH_REDIS_REST_TOKEN: z.preprocess(
      emptyStringToUndefined,
      z.string().optional(),
    ),
    AWS_ACCESS_KEY_ID: z.preprocess(
      emptyStringToUndefined,
      z.string().optional(),
    ),
    AWS_SECRET_ACCESS_KEY: z.preprocess(
      emptyStringToUndefined,
      z.string().optional(),
    ),
    AWS_ENDPOINT_URL_S3: z.preprocess(
      emptyStringToUndefined,
      z.string().optional(),
    ),
    AWS_REGION: z.preprocess(emptyStringToUndefined, z.string().optional()),
    NEON_STORAGE_BUCKET: z.preprocess(
      emptyStringToUndefined,
      z.string().default('pos-assets'),
    ),
    RESEND_API_KEY: z.preprocess(
      emptyStringToUndefined,
      z.string().optional(),
    ),
    RESEND_FROM_EMAIL: z.preprocess(
      emptyStringToUndefined,
      z.string().default('Shelf Sync POS <onboarding@resend.dev>'),
    ),
    SENTRY_DSN: z.preprocess(
      emptyStringToUndefined,
      z.string().optional(),
    ),
    SENTRY_ENVIRONMENT: z.preprocess(
      emptyStringToUndefined,
      z.string().optional(),
    ),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV !== 'production') {
      return;
    }
    if (!data.DATABASE_URL && !data.DATABASE_URL_APP_USER) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['DATABASE_URL'],
        message: 'DATABASE_URL or DATABASE_URL_APP_USER is required in production',
      });
    }
    if (!data.CLERK_SECRET_KEY) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['CLERK_SECRET_KEY'],
        message: 'CLERK_SECRET_KEY is required in production',
      });
    }
    if (!data.DATABASE_URL_APP_USER) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['DATABASE_URL_APP_USER'],
        message:
          'DATABASE_URL_APP_USER (non-bypass app_user role) is required in production so RLS is enforced',
      });
    }
    const origins = data.WEB_ORIGIN.split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (
      origins.length === 0 ||
      origins.some((o) => o === '*' || /localhost|127\.0\.0\.1/.test(o))
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['WEB_ORIGIN'],
        message:
          'WEB_ORIGIN must be an explicit non-localhost origin list in production (no wildcard)',
      });
    }
  });

export interface AppEnv {
  NODE_ENV: 'development' | 'test' | 'production';
  PORT: number;
  WEB_ORIGIN: string;
  ENABLE_SWAGGER: boolean;
  DATABASE_URL?: string;
  DATABASE_URL_UNPOOLED?: string;
  DATABASE_URL_APP_USER?: string;
  CLERK_SECRET_KEY?: string;
  CLERK_PUBLISHABLE_KEY?: string;
  UPSTASH_REDIS_REST_URL?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;
  AWS_ACCESS_KEY_ID?: string;
  AWS_SECRET_ACCESS_KEY?: string;
  AWS_ENDPOINT_URL_S3?: string;
  AWS_REGION?: string;
  NEON_STORAGE_BUCKET: string;
  RESEND_API_KEY?: string;
  RESEND_FROM_EMAIL: string;
  SENTRY_DSN?: string;
  SENTRY_ENVIRONMENT: string;
}

function parseEnv(source?: NodeJS.ProcessEnv): AppEnv {
  if (!source) {
    loadDotenvFiles();
  }

  const parsed = envSchema.parse(source ?? process.env);

  return {
    NODE_ENV: parsed.NODE_ENV,
    PORT: parsed.PORT,
    WEB_ORIGIN: parsed.WEB_ORIGIN,
    ENABLE_SWAGGER:
      parsed.ENABLE_SWAGGER !== undefined
        ? parsed.ENABLE_SWAGGER === 'true'
        : parsed.NODE_ENV !== 'production',
    DATABASE_URL: parsed.DATABASE_URL,
    DATABASE_URL_UNPOOLED: parsed.DATABASE_URL_UNPOOLED,
    DATABASE_URL_APP_USER: parsed.DATABASE_URL_APP_USER,
    CLERK_SECRET_KEY: parsed.CLERK_SECRET_KEY,
    CLERK_PUBLISHABLE_KEY: parsed.CLERK_PUBLISHABLE_KEY,
    UPSTASH_REDIS_REST_URL: parsed.UPSTASH_REDIS_REST_URL,
    UPSTASH_REDIS_REST_TOKEN: parsed.UPSTASH_REDIS_REST_TOKEN,
    AWS_ACCESS_KEY_ID: parsed.AWS_ACCESS_KEY_ID,
    AWS_SECRET_ACCESS_KEY: parsed.AWS_SECRET_ACCESS_KEY,
    AWS_ENDPOINT_URL_S3: parsed.AWS_ENDPOINT_URL_S3,
    AWS_REGION: parsed.AWS_REGION,
    NEON_STORAGE_BUCKET: parsed.NEON_STORAGE_BUCKET,
    RESEND_API_KEY: parsed.RESEND_API_KEY,
    RESEND_FROM_EMAIL: parsed.RESEND_FROM_EMAIL,
    SENTRY_DSN: parsed.SENTRY_DSN,
    SENTRY_ENVIRONMENT: parsed.SENTRY_ENVIRONMENT ?? parsed.NODE_ENV,
  };
}

let cachedEnv: AppEnv | null = null;

/**
 * Loads and validates environment variables. When called without an explicit source
 * the parsed result is memoized so hot paths (guards) do not re-run Zod per request.
 */
export function loadEnv(source?: NodeJS.ProcessEnv): AppEnv {
  if (source) {
    return parseEnv(source);
  }
  if (!cachedEnv) {
    cachedEnv = parseEnv();
  }
  return cachedEnv;
}
