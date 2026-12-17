import { existsSync } from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

const DEV_ONLY_JWT_ACCESS_SECRET = 'dev-only-jwt-access-secret-shelf-sync';
const DEV_ONLY_JWT_REFRESH_SECRET = 'dev-only-jwt-refresh-secret-shelf-sync';

let envLoaded = false;

function loadDotenvFiles(): void {
  if (envLoaded) {
    return;
  }
  envLoaded = true;

  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(__dirname, '../../.env'),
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
    DATABASE_URL: z.preprocess(emptyStringToUndefined, z.string().optional()),
    JWT_ACCESS_SECRET: z.preprocess(
      emptyStringToUndefined,
      z.string().min(16).optional(),
    ),
    JWT_REFRESH_SECRET: z.preprocess(
      emptyStringToUndefined,
      z.string().min(16).optional(),
    ),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV !== 'production') {
      return;
    }
    if (!data.DATABASE_URL) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['DATABASE_URL'],
        message: 'DATABASE_URL is required in production',
      });
    }
    if (!data.JWT_ACCESS_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_ACCESS_SECRET'],
        message: 'JWT_ACCESS_SECRET is required in production',
      });
    }
    if (!data.JWT_REFRESH_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_REFRESH_SECRET'],
        message: 'JWT_REFRESH_SECRET is required in production',
      });
    }
  });

export interface AppEnv {
  NODE_ENV: 'development' | 'test' | 'production';
  PORT: number;
  WEB_ORIGIN: string;
  DATABASE_URL?: string;
  JWT_ACCESS_SECRET: string;
  JWT_REFRESH_SECRET: string;
}

export function loadEnv(source?: NodeJS.ProcessEnv): AppEnv {
  if (!source) {
    loadDotenvFiles();
  }

  const parsed = envSchema.parse(source ?? process.env);

  return {
    NODE_ENV: parsed.NODE_ENV,
    PORT: parsed.PORT,
    WEB_ORIGIN: parsed.WEB_ORIGIN,
    DATABASE_URL: parsed.DATABASE_URL,
    JWT_ACCESS_SECRET: parsed.JWT_ACCESS_SECRET ?? DEV_ONLY_JWT_ACCESS_SECRET,
    JWT_REFRESH_SECRET: parsed.JWT_REFRESH_SECRET ?? DEV_ONLY_JWT_REFRESH_SECRET,
  };
}
