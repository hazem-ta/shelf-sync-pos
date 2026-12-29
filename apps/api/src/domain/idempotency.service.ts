import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import type { TenantTransaction } from '../database/database.service';
import { acquireAdvisoryLock } from '../database/pg-helpers';
import { idempotencyKeys } from '../database/schema';

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (value instanceof Date) {
    return JSON.stringify(value.toISOString());
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => (item === undefined ? 'null' : canonicalJson(item))).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries
    .map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`)
    .join(',')}}`;
}

function hashRequest(method: string, path: string, payload: unknown): string {
  return createHash('sha256')
    .update(`${method.toUpperCase()}:${path}:${canonicalJson(payload ?? null)}`)
    .digest('hex');
}

export interface IdempotencyExecuteOptions {
  tenantId: string;
  idempotencyKey?: string | null;
  method: string;
  path: string;
  payload: unknown;
  statusCode?: number;
}

@Injectable()
export class IdempotencyService {
  async execute<T>(
    tx: TenantTransaction,
    options: IdempotencyExecuteOptions,
    handler: () => Promise<T>,
  ): Promise<T> {
    const rawKey = options.idempotencyKey?.trim();
    if (!rawKey) {
      return handler();
    }

    if (rawKey.length > 128) {
      throw new BadRequestException(
        'مفتاح منع التكرار Idempotency-Key يتجاوز 128 حرفاً',
      );
    }

    await acquireAdvisoryLock(
      tx,
      `idempotency:${options.tenantId}:${rawKey}`,
    );

    const requestHash = hashRequest(
      options.method,
      options.path,
      options.payload,
    );

    const [existing] = await tx
      .select()
      .from(idempotencyKeys)
      .where(
        and(
          eq(idempotencyKeys.tenantId, options.tenantId),
          eq(idempotencyKeys.key, rawKey),
        ),
      )
      .limit(1);

    if (existing) {
      if (existing.requestHash !== requestHash) {
        throw new ConflictException(
          'تم استخدام نفس مفتاح Idempotency-Key مع بيانات طلب مختلفة',
        );
      }
      return existing.responseBody as T;
    }

    const result = await handler();

    await tx.insert(idempotencyKeys).values({
      tenantId: options.tenantId,
      key: rawKey,
      method: options.method.toUpperCase(),
      path: options.path,
      requestHash,
      statusCode: options.statusCode ?? 201,
      responseBody: result as Record<string, unknown>,
    });

    return result;
  }
}
