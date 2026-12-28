import { BadRequestException } from '@nestjs/common';
import { resolvePermissions, type UserRole } from '@shelf-sync/shared';
import { describe, expect, it, vi } from 'vitest';
import type { AuthContext } from '../auth/auth.types';
import type {
  DatabaseService,
  TenantTransaction,
} from '../database/database.service';
import type { BalanceService } from '../domain/balance.service';
import type { IdempotencyService } from '../domain/idempotency.service';
import { SafesService } from './safes.service';

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const RECORD_ID = '22222222-2222-4222-8222-222222222222';

function makeAuth(role: UserRole): AuthContext {
  return {
    userId: `user_${role}`,
    clerkOrgId: 'org_test',
    role,
    permissions: resolvePermissions(role),
  };
}

function makeSettings(overrides: Record<string, unknown> = {}) {
  return {
    tenantId: TENANT_ID,
    shopName: 'متجر تجريبي',
    shopAddress: '',
    shopPhone: '',
    logoObjectKey: null,
    timezone: 'Africa/Cairo',
    currencyCode: 'EGP',
    currencyLabel: 'ج.م',
    taxEnabled: false,
    taxRateBps: 0,
    cardSafeEnabled: true,
    openingCashBalance: 10_000,
    openingWalletBalance: 5_000,
    openingCardBalance: 0,
    openingStockDone: false,
    nextInvoiceSerial: 1,
    nextPurchaseSerial: 1,
    nextSaleReturnSerial: 1,
    nextPurchaseReturnSerial: 1,
    printFormat: 'a4',
    updatedAt: new Date('2026-06-01T10:00:00.000Z'),
    ...overrides,
  };
}

function createHarness(options: {
  settings?: ReturnType<typeof makeSettings>;
  safeBalances?: { cash: number; wallet: number; card: number; total: number };
  selectQueue?: unknown[];
  insertReturning?: unknown[];
  updateReturning?: unknown[];
}) {
  const selectQueue = [...(options.selectQueue ?? [])];
  const selectCallCount = { count: 0 };

  const mockTx = {
    select: vi.fn(() => {
      selectCallCount.count += 1;
      const next = selectQueue.shift() ?? [];
      const chain = {
        from: vi.fn(() => chain),
        where: vi.fn(() => chain),
        orderBy: vi.fn(() => chain),
        limit: vi.fn(() => Promise.resolve(next)),
      };
      return chain;
    }),
    insert: vi.fn(() => ({
      values: vi.fn((vals: unknown) => ({
        returning: vi.fn(async () => options.insertReturning ?? [vals]),
      })),
    })),
    update: vi.fn(() => ({
      set: vi.fn(() => ({
        where: vi.fn(() => ({
          returning: vi.fn(async () => options.updateReturning ?? []),
        })),
      })),
    })),
  } as unknown as TenantTransaction;

  const databaseService = {
    withTenant: vi.fn(
      async (
        _tenantId: string,
        fn: (tx: TenantTransaction) => Promise<unknown>,
      ) => fn(mockTx),
    ),
  } as unknown as DatabaseService;

  const balanceService = {
    lockSafes: vi.fn(async () => {}),
    getTenantSettingsOrThrow: vi.fn(
      async () => options.settings ?? makeSettings(),
    ),
    assertDateNotFuture: vi.fn(),
    assertSafeEnabled: vi.fn(),
    computeSafeBalances: vi.fn(
      async () =>
        options.safeBalances ?? {
          cash: 50_000,
          wallet: 20_000,
          card: 10_000,
          total: 80_000,
        },
    ),
  } as unknown as BalanceService;

  const idempotencyService = {
    execute: vi.fn(
      async (
        _tx: TenantTransaction,
        _opts: unknown,
        handler: () => Promise<unknown>,
      ) => handler(),
    ),
  } as unknown as IdempotencyService;

  const service = new SafesService(
    databaseService,
    balanceService,
    idempotencyService,
  );

  return { service, balanceService, selectCallCount };
}

describe('SafesService', () => {
  describe('getSummary RBAC redaction', () => {
    it('redacts openingBalances and ownerTransactions when caller lacks safes:manage', async () => {
      const now = new Date('2026-06-15T10:00:00.000Z');
      const { service, selectCallCount } = createHarness({
        selectQueue: [
          [
            {
              id: RECORD_ID,
              tenantId: TENANT_ID,
              safeType: 'cash',
              category: 'إيجار',
              amount: 1_000,
              date: '2026-06-15',
              notes: '',
              createdByUserId: 'user_manager',
              cancelledAt: null,
              cancelledByUserId: null,
              cancelReason: null,
              createdAt: now,
            },
          ],
          [],
        ],
      });

      const summary = await service.getSummary(TENANT_ID, makeAuth('manager'));

      expect(summary.openingBalances).toBeNull();
      expect(summary.ownerTransactions).toBeNull();
      expect(summary.expenses).toHaveLength(1);
      // Only expenses + transfers queried (owner_transactions skipped)
      expect(selectCallCount.count).toBe(2);
    });

    it('includes openingBalances and ownerTransactions for owner with safes:manage', async () => {
      const now = new Date('2026-06-15T10:00:00.000Z');
      const { service, selectCallCount } = createHarness({
        settings: makeSettings({
          openingCashBalance: 15_000,
          openingWalletBalance: 7_000,
          openingCardBalance: 2_000,
        }),
        selectQueue: [
          [],
          [],
          [
            {
              id: RECORD_ID,
              tenantId: TENANT_ID,
              type: 'deposit',
              safeType: 'cash',
              amount: 5_000,
              date: '2026-06-15',
              notes: '',
              createdByUserId: 'user_owner',
              cancelledAt: null,
              cancelledByUserId: null,
              cancelReason: null,
              createdAt: now,
            },
          ],
        ],
      });

      const summary = await service.getSummary(TENANT_ID, makeAuth('owner'));

      expect(summary.openingBalances).toEqual({
        cash: 15_000,
        wallet: 7_000,
        card: 2_000,
      });
      expect(summary.ownerTransactions).toHaveLength(1);
      expect(selectCallCount.count).toBe(3);
    });
  });

  describe('updateOpeningBalances', () => {
    it('rejects opening balance change that makes a safe derived balance negative', async () => {
      // openingCashBalance = 20_000, derived cash = 5_000 (meaning net -15_000 movements)
      // setting openingCashBalance to 10_000 => 5_000 - 20_000 + 10_000 = -5_000 < 0
      const { service } = createHarness({
        settings: makeSettings({ openingCashBalance: 20_000 }),
        safeBalances: { cash: 5_000, wallet: 10_000, card: 0, total: 15_000 },
      });

      await expect(
        service.updateOpeningBalances(TENANT_ID, {
          openingCashBalance: 10_000,
          openingWalletBalance: 5_000,
          openingCardBalance: 0,
          cardSafeEnabled: false,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects disabling cardSafeEnabled when resulting card safe balance is non-zero', async () => {
      const { service } = createHarness({
        settings: makeSettings({
          openingCardBalance: 0,
          cardSafeEnabled: true,
        }),
        safeBalances: { cash: 10_000, wallet: 5_000, card: 3_000, total: 18_000 },
      });

      await expect(
        service.updateOpeningBalances(TENANT_ID, {
          openingCashBalance: 10_000,
          openingWalletBalance: 5_000,
          openingCardBalance: 0,
          cardSafeEnabled: false,
        }),
      ).rejects.toThrow(
        new BadRequestException(
          'لا يمكن تعطيل خزنة البطاقات طالما يوجد بها رصيد',
        ),
      );
    });
  });

  describe('non-negative balance enforcement on expenses, transfers, and owner transactions', () => {
    it('rejects expense exceeding safe balance', async () => {
      const { service } = createHarness({
        safeBalances: { cash: 2_000, wallet: 0, card: 0, total: 2_000 },
      });

      await expect(
        service.createExpense(
          TENANT_ID,
          {
            safeType: 'cash',
            category: 'إيجار',
            amount: 5_000,
            date: '2026-06-15',
          },
          makeAuth('manager'),
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects transfer when source safe is insufficient and rejects cancel when destination safe is insufficient', async () => {
      const createInsufficient = createHarness({
        safeBalances: { cash: 1_000, wallet: 50_000, card: 0, total: 51_000 },
      });

      await expect(
        createInsufficient.service.createTransfer(
          TENANT_ID,
          {
            fromSafeType: 'cash',
            toSafeType: 'wallet',
            amount: 5_000,
            date: '2026-06-15',
          },
          makeAuth('owner'),
        ),
      ).rejects.toThrow(BadRequestException);

      const now = new Date('2026-06-15T10:00:00.000Z');
      const cancelInsufficient = createHarness({
        selectQueue: [
          [
            {
              id: RECORD_ID,
              tenantId: TENANT_ID,
              fromSafeType: 'cash',
              toSafeType: 'wallet',
              amount: 10_000,
              date: '2026-06-15',
              notes: '',
              createdByUserId: 'user_owner',
              cancelledAt: null,
              cancelledByUserId: null,
              cancelReason: null,
              createdAt: now,
            },
          ],
        ],
        safeBalances: { cash: 50_000, wallet: 4_000, card: 0, total: 54_000 },
      });

      await expect(
        cancelInsufficient.service.cancelTransfer(
          TENANT_ID,
          RECORD_ID,
          { reason: 'خطأ' },
          makeAuth('owner'),
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects owner withdrawal exceeding safe balance and rejects cancelling deposit when safe balance is insufficient', async () => {
      const withdrawalInsufficient = createHarness({
        safeBalances: { cash: 2_000, wallet: 0, card: 0, total: 2_000 },
      });

      await expect(
        withdrawalInsufficient.service.createOwnerTransaction(
          TENANT_ID,
          {
            type: 'withdrawal',
            safeType: 'cash',
            amount: 5_000,
            date: '2026-06-15',
          },
          makeAuth('owner'),
        ),
      ).rejects.toThrow(BadRequestException);

      const now = new Date('2026-06-15T10:00:00.000Z');
      const cancelDepositInsufficient = createHarness({
        selectQueue: [
          [
            {
              id: RECORD_ID,
              tenantId: TENANT_ID,
              type: 'deposit',
              safeType: 'cash',
              amount: 15_000,
              date: '2026-06-15',
              notes: '',
              createdByUserId: 'user_owner',
              cancelledAt: null,
              cancelledByUserId: null,
              cancelReason: null,
              createdAt: now,
            },
          ],
        ],
        safeBalances: { cash: 5_000, wallet: 0, card: 0, total: 5_000 },
      });

      await expect(
        cancelDepositInsufficient.service.cancelOwnerTransaction(
          TENANT_ID,
          RECORD_ID,
          { reason: 'مرتجع' },
          makeAuth('owner'),
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
