import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it, vi } from 'vitest';
import type { TenantTransaction } from './database.service';
import { acquireAdvisoryLock, parsePgBigInt } from './pg-helpers';

describe('pg-helpers', () => {
  describe('parsePgBigInt', () => {
    it('parses Postgres numeric strings, numbers, bigints, and nullish values', () => {
      expect(parsePgBigInt(null)).toBe(0);
      expect(parsePgBigInt(undefined)).toBe(0);
      expect(parsePgBigInt('0')).toBe(0);
      expect(parsePgBigInt('125050')).toBe(125050);
      expect(parsePgBigInt('-500')).toBe(-500);
      expect(parsePgBigInt('  4200  ')).toBe(4200);
      expect(parsePgBigInt(999)).toBe(999);
      expect(parsePgBigInt(100000n)).toBe(100000);
    });

    it('throws RangeError on floats, invalid strings, or safe-integer overflows', () => {
      expect(() => parsePgBigInt('12.50')).toThrow(RangeError);
      expect(() => parsePgBigInt('abc')).toThrow(RangeError);
      expect(() => parsePgBigInt(12.5)).toThrow(RangeError);
      expect(() => parsePgBigInt(Number.NaN)).toThrow(RangeError);
      expect(() => parsePgBigInt('9007199254740992')).toThrow(RangeError);
      expect(() => parsePgBigInt(9007199254740992n)).toThrow(RangeError);
    });
  });

  describe('acquireAdvisoryLock', () => {
    it('executes pg_advisory_xact_lock(hashtextextended($1, 0)) inside the transaction', async () => {
      const executed: SQL[] = [];
      const mockTx = {
        execute: vi.fn(async (query: SQL) => {
          executed.push(query);
          return { rows: [] };
        }),
      } as unknown as TenantTransaction;

      await acquireAdvisoryLock(mockTx, 'tenant-1:safe:cash');

      expect(executed).toHaveLength(1);
      const compiled = new PgDialect().sqlToQuery(executed[0]);
      expect(compiled.sql).toBe(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
      );
      expect(compiled.params).toEqual(['tenant-1:safe:cash']);
    });
  });
});
