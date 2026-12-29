import { sql } from 'drizzle-orm';
import type { TenantTransaction } from './database.service';

const INTEGER_STRING_PATTERN = /^-?\d+$/;

/**
 * Safely converts a PostgreSQL BIGINT / SUM(bigint) value (returned by `pg` as a string, number, or bigint)
 * into a JavaScript safe integer. Throws a RangeError if the value is not a valid safe integer.
 */
export function parsePgBigInt(
  value: string | number | bigint | null | undefined,
): number {
  if (value === null || value === undefined) {
    return 0;
  }

  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) {
      throw new RangeError(`PostgreSQL bigint value is not a safe integer: ${value}`);
    }
    return value;
  }

  if (typeof value === 'bigint') {
    if (
      value < BigInt(Number.MIN_SAFE_INTEGER) ||
      value > BigInt(Number.MAX_SAFE_INTEGER)
    ) {
      throw new RangeError(
        `PostgreSQL bigint value exceeds JS safe integer range: ${value.toString()}`,
      );
    }
    return Number(value);
  }

  const trimmed = value.trim();
  if (!INTEGER_STRING_PATTERN.test(trimmed)) {
    throw new RangeError(`Invalid PostgreSQL bigint string: "${value}"`);
  }

  const parsed = BigInt(trimmed);
  if (
    parsed < BigInt(Number.MIN_SAFE_INTEGER) ||
    parsed > BigInt(Number.MAX_SAFE_INTEGER)
  ) {
    throw new RangeError(
      `PostgreSQL bigint value exceeds JS safe integer range: ${trimmed}`,
    );
  }

  return Number(parsed);
}

/**
 * Acquires a transaction-scoped PostgreSQL advisory lock for serializing
 * tenant-scoped critical sections (e.g., invoice serials, safe balances).
 */
export async function acquireAdvisoryLock(
  tx: TenantTransaction,
  lockKey: string,
): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`);
}
