import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it, vi } from 'vitest';
import {
  type DatabaseClient,
  DatabaseService,
} from './database.service';

describe('DatabaseService', () => {
  const validTenantId = '11111111-1111-4111-8111-111111111111';

  describe('checkHealth', () => {
    it('returns unconfigured when DATABASE_URL is not set', async () => {
      const service = new DatabaseService({ databaseUrl: undefined });
      await expect(service.checkHealth()).resolves.toBe('unconfigured');
    });

    it('returns connected when SELECT 1 succeeds', async () => {
      const mockDb = {
        execute: vi.fn().mockResolvedValue({ rows: [{ '?column?': 1 }] }),
      } as unknown as DatabaseClient;

      const service = new DatabaseService({ db: mockDb });
      await expect(service.checkHealth()).resolves.toBe('connected');
    });

    it('returns error when database query fails', async () => {
      const mockDb = {
        execute: vi.fn().mockRejectedValue(new Error('connection failed')),
      } as unknown as DatabaseClient;

      const service = new DatabaseService({ db: mockDb });
      await expect(service.checkHealth()).resolves.toBe('error');
    });
  });

  describe('withTenant', () => {
    it.each([
      '',
      'not-a-uuid',
      '12345',
      '11111111-1111-1111-1111-11111111111g',
      "11111111-1111-1111-1111-111111111111'; DROP TABLE tenants;--",
    ])('rejects invalid tenant UUID: %s', async (invalidId) => {
      const service = new DatabaseService({ databaseUrl: undefined });

      await expect(
        service.withTenant(invalidId, async () => 'never'),
      ).rejects.toThrow('Invalid tenant ID format');
    });

    it('throws when DB is unconfigured', async () => {
      const service = new DatabaseService({ databaseUrl: undefined });

      await expect(
        service.withTenant(validTenantId, async () => 'never'),
      ).rejects.toThrow('Database is not configured');
    });

    it('sets app.current_tenant_id inside the transaction before calling fn(tx)', async () => {
      const callOrder: string[] = [];
      const executedQueries: SQL[] = [];

      const mockTx = {
        execute: vi.fn(async (query: SQL) => {
          callOrder.push('set_config');
          executedQueries.push(query);
          return { rows: [] };
        }),
      };

      const mockDb = {
        transaction: vi.fn(async (callback: (tx: typeof mockTx) => Promise<unknown>) => {
          callOrder.push('begin_tx');
          const result = await callback(mockTx);
          callOrder.push('end_tx');
          return result;
        }),
      } as unknown as DatabaseClient;

      const service = new DatabaseService({ db: mockDb });
      const callbackResult = await service.withTenant(validTenantId, async (tx) => {
        expect(tx).toBe(mockTx);
        callOrder.push('fn');
        return { ok: true };
      });

      expect(callbackResult).toEqual({ ok: true });
      expect(callOrder).toEqual(['begin_tx', 'set_config', 'fn', 'end_tx']);
      expect(executedQueries).toHaveLength(1);

      const compiled = new PgDialect().sqlToQuery(executedQueries[0]);
      expect(compiled.sql).toBe(
        "SELECT set_config('app.current_tenant_id', $1, true)",
      );
      expect(compiled.params).toEqual([validTenantId]);
    });
  });
});
