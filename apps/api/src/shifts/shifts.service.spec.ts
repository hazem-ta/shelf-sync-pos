import { ConflictException, ForbiddenException } from '@nestjs/common';
import { POS_PERMISSIONS, ROLE_PERMISSIONS } from '@shelf-sync/shared';
import { describe, expect, it, vi } from 'vitest';
import type { AuthContext } from '../auth/auth.types';
import type { DatabaseService } from '../database/database.service';
import { ShiftsService } from './shifts.service';

const TENANT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SHIFT_ID = '11111111-1111-4111-8111-111111111111';

const cashierAuth: AuthContext = {
  userId: 'cashier_1',
  clerkOrgId: 'org_test',
  role: 'cashier',
  permissions: new Set(ROLE_PERMISSIONS.cashier),
};

const ownerAuth: AuthContext = {
  userId: 'owner_1',
  clerkOrgId: 'org_test',
  role: 'owner',
  permissions: new Set(POS_PERMISSIONS),
};

describe('ShiftsService unit checks', () => {
  it('rejects opening a second shift while one is already open', async () => {
    const tx = {
      execute: vi.fn(async () => ({ rows: [] })),
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [{ id: SHIFT_ID }],
          }),
        }),
      }),
    };

    const service = new ShiftsService({
      withTenant: vi.fn(async (_t: string, fn: (t: unknown) => unknown) =>
        fn(tx),
      ),
    } as unknown as DatabaseService);

    await expect(
      service.openShift(TENANT_ID, { openingFloat: 1000 }, cashierAuth),
    ).rejects.toThrow(ConflictException);
  });

  it('prevents cashier from closing another user shift', async () => {
    const tx = {
      execute: vi.fn(async () => ({ rows: [] })),
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [
              {
                id: SHIFT_ID,
                cashierUserId: 'other_cashier',
                status: 'open',
                openingFloat: 0,
                openedAt: new Date(),
              },
            ],
          }),
        }),
      }),
    };

    const service = new ShiftsService({
      withTenant: vi.fn(async (_t: string, fn: (t: unknown) => unknown) =>
        fn(tx),
      ),
    } as unknown as DatabaseService);

    await expect(
      service.closeShift(TENANT_ID, SHIFT_ID, { countedCash: 0 }, cashierAuth),
    ).rejects.toThrow(ForbiddenException);
  });

  it('computes expectedCash and variance accurately when closing shift', async () => {
    const openedAt = new Date('2026-06-01T08:00:00.000Z');
    const tx = {
      execute: vi
        .fn()
        .mockResolvedValueOnce({ rows: [] }) // safes advisory lock
        .mockResolvedValueOnce({ rows: [] }) // shift advisory lock
        .mockResolvedValueOnce({
          rows: [{ now: new Date('2026-06-01T16:00:00.000Z') }],
        }) // clock_timestamp()
        .mockResolvedValueOnce({
          rows: [
            {
              sales_count: '2',
              sales_total: '30000',
              cash_sales_total: '25000',
              wallet_sales_total: '0',
              card_sales_total: '0',
              credit_sales_total: '5000',
              cash_customer_payments_total: '3000',
              cash_returns_total: '2000',
              cash_expenses_total: '1000',
            },
          ],
        }),
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [
              {
                id: SHIFT_ID,
                cashierUserId: 'owner_1',
                status: 'open',
                openingFloat: 10000,
                openedAt,
                notes: '',
                closingNotes: '',
              },
            ],
          }),
        }),
      }),
      update: () => ({
        set: (patch: Record<string, unknown>) => ({
          where: () => ({
            returning: async () => [
              {
                id: SHIFT_ID,
                cashierUserId: 'owner_1',
                openedAt,
                notes: '',
                ...patch,
              },
            ],
          }),
        }),
      }),
    };

    const service = new ShiftsService({
      withTenant: vi.fn(async (_t: string, fn: (t: unknown) => unknown) =>
        fn(tx),
      ),
    } as unknown as DatabaseService);

    const closed = await service.closeShift(
      TENANT_ID,
      SHIFT_ID,
      { countedCash: 34500, closingNotes: 'عجز 5 ج.م' },
      ownerAuth,
    );

    // 10000 + 25000 + 3000 - 2000 - 1000 = 35000
    expect(closed.expectedCash).toBe(35000);
    expect(closed.countedCash).toBe(34500);
    expect(closed.varianceAmount).toBe(-500);
    expect(closed.status).toBe('closed');
  });
});
