import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { resolvePermissions, type UserRole } from '@shelf-sync/shared';
import { describe, expect, it, vi } from 'vitest';
import type { AuthContext } from '../auth/auth.types';
import type {
  DatabaseService,
  TenantTransaction,
} from '../database/database.service';
import type { BalanceService } from '../domain/balance.service';
import type { IdempotencyService } from '../domain/idempotency.service';
import { PartiesService } from './parties.service';

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const CUSTOMER_ID = '22222222-2222-4222-8222-222222222222';
const SUPPLIER_ID = '33333333-3333-4333-8333-333333333333';
const PAYMENT_ID = '44444444-4444-4444-8444-444444444444';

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
    openingCashBalance: 0,
    openingWalletBalance: 0,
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
  selectQueue?: unknown[];
  insertReturning?: unknown[];
  insertError?: unknown;
  updateReturning?: unknown[];
  customerBalance?: number;
  supplierBalance?: number;
  safeBalances?: { cash: number; wallet: number; card: number; total: number };
}) {
  const callOrder: string[] = [];
  const insertedValues: unknown[] = [];
  const updatedSets: unknown[] = [];
  const selectQueue = [...(options.selectQueue ?? [])];

  const mockTx = {
    select: vi.fn(() => {
      const next = selectQueue.shift() ?? [];
      const chain = {
        from: vi.fn(() => chain),
        where: vi.fn(() => chain),
        orderBy: vi.fn(() => Promise.resolve(next)),
        limit: vi.fn(() => Promise.resolve(next)),
      };
      return chain;
    }),
    insert: vi.fn(() => ({
      values: vi.fn((vals: unknown) => {
        insertedValues.push(vals);
        return {
          returning: vi.fn(async () => {
            if (options.insertError) {
              throw options.insertError;
            }
            return options.insertReturning ?? [vals];
          }),
        };
      }),
    })),
    update: vi.fn(() => ({
      set: vi.fn((vals: unknown) => {
        updatedSets.push(vals);
        return {
          where: vi.fn(() => ({
            returning: vi.fn(async () => options.updateReturning ?? []),
          })),
        };
      }),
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
    lockSafes: vi.fn(async () => {
      callOrder.push('lockSafes');
    }),
    lockCustomer: vi.fn(async () => {
      callOrder.push('lockCustomer');
    }),
    lockSupplier: vi.fn(async () => {
      callOrder.push('lockSupplier');
    }),
    getTenantSettingsOrThrow: vi.fn(async () => makeSettings()),
    assertDateNotFuture: vi.fn(),
    assertSafeEnabled: vi.fn(),
    computeCustomerBalance: vi.fn(async () => options.customerBalance ?? 0),
    computeSupplierBalance: vi.fn(async () => options.supplierBalance ?? 0),
    computeCustomerBalancesMap: vi.fn(async () => new Map()),
    computeSupplierBalancesMap: vi.fn(async () => new Map()),
    computeSafeBalances: vi.fn(
      async () =>
        options.safeBalances ?? {
          cash: 100_000,
          wallet: 50_000,
          card: 0,
          total: 150_000,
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

  const service = new PartiesService(
    databaseService,
    balanceService,
    idempotencyService,
  );

  return {
    service,
    callOrder,
    insertedValues,
    updatedSets,
    balanceService,
    idempotencyService,
  };
}

describe('PartiesService', () => {
  describe('createCustomer', () => {
    it('forces openingBalance to 0 for cashier role (no parties:manage)', async () => {
      const now = new Date('2026-06-15T10:00:00.000Z');
      const { service, insertedValues } = createHarness({
        insertReturning: [
          {
            id: CUSTOMER_ID,
            tenantId: TENANT_ID,
            name: 'أحمد علي',
            normalizedName: 'احمد علي',
            phone: '01012345678',
            address: '',
            openingBalance: 0,
            notes: '',
            isActive: true,
            createdAt: now,
            updatedAt: now,
          },
        ],
      });

      const created = await service.createCustomer(
        TENANT_ID,
        {
          name: 'أحمد علي',
          phone: '+201012345678',
          openingBalance: 50_000,
        },
        makeAuth('cashier'),
      );

      expect(insertedValues[0]).toMatchObject({
        openingBalance: 0,
        phone: '01012345678',
        normalizedName: 'احمد علي',
      });
      expect(created.openingBalance).toBe(0);
      expect(created.currentBalance).toBe(0);
    });

    it('preserves openingBalance for manager/owner with parties:manage', async () => {
      const now = new Date('2026-06-15T10:00:00.000Z');
      const { service, insertedValues } = createHarness({
        insertReturning: [
          {
            id: CUSTOMER_ID,
            tenantId: TENANT_ID,
            name: 'شركة النور',
            normalizedName: 'شركه النور',
            phone: null,
            address: '',
            openingBalance: 50_000,
            notes: '',
            isActive: true,
            createdAt: now,
            updatedAt: now,
          },
        ],
      });

      const created = await service.createCustomer(
        TENANT_ID,
        {
          name: 'شركة النور',
          openingBalance: 50_000,
        },
        makeAuth('manager'),
      );

      expect(insertedValues[0]).toMatchObject({ openingBalance: 50_000 });
      expect(created.openingBalance).toBe(50_000);
      expect(created.currentBalance).toBe(50_000);
    });

    it('rejects users without parties:manage or pos:sell', async () => {
      const { service } = createHarness({});
      const restrictedAuth: AuthContext = {
        userId: 'user_restricted',
        clerkOrgId: 'org_test',
        role: 'cashier',
        permissions: new Set(['parties:read']),
      };

      await expect(
        service.createCustomer(TENANT_ID, { name: 'عميل' }, restrictedAuth),
      ).rejects.toThrow(ForbiddenException);
    });

    it('maps PostgreSQL unique phone/name violations to Arabic ConflictException', async () => {
      const phoneConflict = createHarness({
        insertError: {
          code: '23505',
          constraint: 'customers_tenant_phone_uidx',
        },
      });
      await expect(
        phoneConflict.service.createCustomer(
          TENANT_ID,
          { name: 'عميل 1', phone: '01012345678' },
          makeAuth('owner'),
        ),
      ).rejects.toThrow(new ConflictException('رقم الهاتف مسجل بالفعل'));

      const nameConflict = createHarness({
        insertError: {
          cause: {
            code: '23505',
            constraint: 'customers_tenant_normalized_name_uidx',
          },
        },
      });
      await expect(
        nameConflict.service.createCustomer(
          TENANT_ID,
          { name: 'عميل مكرر' },
          makeAuth('owner'),
        ),
      ).rejects.toThrow(new ConflictException('الاسم مسجل بالفعل'));
    });
  });

  describe('updateCustomer & updateSupplier openingBalance guards', () => {
    it('rejects lowering openingBalance below already-recorded payments', async () => {
      const now = new Date('2026-06-15T10:00:00.000Z');
      const { service, balanceService } = createHarness({
        selectQueue: [
          [
            {
              id: CUSTOMER_ID,
              tenantId: TENANT_ID,
              name: 'عميل',
              normalizedName: 'عميل',
              phone: null,
              address: '',
              openingBalance: 10_000,
              notes: '',
              isActive: true,
              createdAt: now,
              updatedAt: now,
            },
          ],
        ],
        // currentBalance = 2_000 means 8_000 in active payments exist;
        // changing openingBalance to 5_000 => 2_000 - 10_000 + 5_000 = -3_000 < 0
        customerBalance: 2_000,
      });

      await expect(
        service.updateCustomer(TENANT_ID, CUSTOMER_ID, {
          openingBalance: 5_000,
        }),
      ).rejects.toThrow(BadRequestException);
      expect(balanceService.lockCustomer).toHaveBeenCalledWith(
        expect.anything(),
        TENANT_ID,
        CUSTOMER_ID,
      );
    });
  });

  describe('customer & supplier payments lock ordering & non-negative invariants', () => {
    it('acquires lockSafes THEN lockCustomer on createCustomerPayment and rejects overpayment', async () => {
      const now = new Date('2026-06-15T10:00:00.000Z');
      const { service, callOrder } = createHarness({
        customerBalance: 10_000,
        insertReturning: [
          {
            id: PAYMENT_ID,
            tenantId: TENANT_ID,
            customerId: CUSTOMER_ID,
            safeType: 'cash',
            amount: 4_000,
            date: '2026-06-15',
            notes: '',
            createdByUserId: 'user_owner',
            cancelledAt: null,
            cancelledByUserId: null,
            cancelReason: null,
            createdAt: now,
          },
        ],
      });

      const res = await service.createCustomerPayment(
        TENANT_ID,
        CUSTOMER_ID,
        { safeType: 'cash', amount: 4_000, date: '2026-06-15' },
        makeAuth('owner'),
        'idem-1',
      );

      expect(callOrder).toEqual(['lockSafes', 'lockCustomer']);
      expect(res.currentBalance).toBe(6_000);

      await expect(
        service.createCustomerPayment(
          TENANT_ID,
          CUSTOMER_ID,
          { safeType: 'cash', amount: 12_000, date: '2026-06-15' },
          makeAuth('owner'),
        ),
      ).rejects.toThrow(
        new BadRequestException('مبلغ التحصيل يتجاوز مديونية العميل الحالية'),
      );
    });

    it('acquires lockSafes THEN lockCustomer on cancelCustomerPayment and blocks if safe balance insufficient', async () => {
      const now = new Date('2026-06-15T10:00:00.000Z');
      const { service, callOrder } = createHarness({
        selectQueue: [
          [
            {
              id: PAYMENT_ID,
              tenantId: TENANT_ID,
              customerId: CUSTOMER_ID,
              safeType: 'cash',
              amount: 20_000,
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
        service.cancelCustomerPayment(
          TENANT_ID,
          CUSTOMER_ID,
          PAYMENT_ID,
          { reason: 'خطأ' },
          makeAuth('owner'),
        ),
      ).rejects.toThrow(
        new BadRequestException(
          'لا يمكن إلغاء التحصيل لأن رصيد الخزنة الحالي غير كافٍ',
        ),
      );
      expect(callOrder).toEqual(['lockSafes', 'lockCustomer']);
    });

    it('acquires lockSafes THEN lockSupplier on createSupplierPayment and checks both payable & safe balance', async () => {
      const tooMuchForSupplier = createHarness({
        supplierBalance: 5_000,
        safeBalances: { cash: 100_000, wallet: 0, card: 0, total: 100_000 },
      });

      await expect(
        tooMuchForSupplier.service.createSupplierPayment(
          TENANT_ID,
          SUPPLIER_ID,
          { safeType: 'cash', amount: 8_000, date: '2026-06-15' },
          makeAuth('owner'),
        ),
      ).rejects.toThrow(
        new BadRequestException('مبلغ السداد يتجاوز مستحقات المورد الحالية'),
      );
      expect(tooMuchForSupplier.callOrder).toEqual([
        'lockSafes',
        'lockSupplier',
      ]);

      const tooMuchForSafe = createHarness({
        supplierBalance: 50_000,
        safeBalances: { cash: 3_000, wallet: 0, card: 0, total: 3_000 },
      });

      await expect(
        tooMuchForSafe.service.createSupplierPayment(
          TENANT_ID,
          SUPPLIER_ID,
          { safeType: 'cash', amount: 10_000, date: '2026-06-15' },
          makeAuth('owner'),
        ),
      ).rejects.toThrow(
        new BadRequestException('رصيد الخزنة المختارة غير كافٍ لإتمام السداد'),
      );
      expect(tooMuchForSafe.callOrder).toEqual(['lockSafes', 'lockSupplier']);
    });

    it('acquires lockSafes THEN lockSupplier on cancelSupplierPayment', async () => {
      const now = new Date('2026-06-15T10:00:00.000Z');
      const { service, callOrder } = createHarness({
        selectQueue: [
          [
            {
              id: PAYMENT_ID,
              tenantId: TENANT_ID,
              supplierId: SUPPLIER_ID,
              safeType: 'cash',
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
        updateReturning: [
          {
            id: PAYMENT_ID,
            tenantId: TENANT_ID,
            supplierId: SUPPLIER_ID,
            safeType: 'cash',
            amount: 10_000,
            date: '2026-06-15',
            notes: '',
            createdByUserId: 'user_owner',
            cancelledAt: now,
            cancelledByUserId: 'user_owner',
            cancelReason: 'إلغاء',
            createdAt: now,
          },
        ],
        supplierBalance: 50_000,
      });

      const res = await service.cancelSupplierPayment(
        TENANT_ID,
        SUPPLIER_ID,
        PAYMENT_ID,
        { reason: 'إلغاء' },
        makeAuth('owner'),
      );

      expect(callOrder).toEqual(['lockSafes', 'lockSupplier']);
      expect(res.currentBalance).toBe(50_000);
      expect(res.payment.cancelReason).toBe('إلغاء');
    });
  });

  describe('statements running balance', () => {
    it('computes chronological running balance and ignores cancelled payments without deducting', async () => {
      const createdAt = new Date('2026-06-01T08:00:00.000Z');
      const { service } = createHarness({
        selectQueue: [
          [
            {
              id: CUSTOMER_ID,
              tenantId: TENANT_ID,
              name: 'عميل كشف حساب',
              normalizedName: 'عميل كشف حساب',
              phone: null,
              address: '',
              openingBalance: 10_000,
              notes: '',
              isActive: true,
              createdAt,
              updatedAt: createdAt,
            },
          ],
          [
            {
              id: 'p1',
              tenantId: TENANT_ID,
              customerId: CUSTOMER_ID,
              safeType: 'cash',
              amount: 3_000,
              date: '2026-06-02',
              notes: '',
              createdByUserId: 'user_owner',
              cancelledAt: null,
              cancelledByUserId: null,
              cancelReason: null,
              createdAt: new Date('2026-06-02T10:00:00.000Z'),
            },
            {
              id: 'p2',
              tenantId: TENANT_ID,
              customerId: CUSTOMER_ID,
              safeType: 'wallet',
              amount: 5_000,
              date: '2026-06-03',
              notes: '',
              createdByUserId: 'user_owner',
              cancelledAt: new Date('2026-06-04T10:00:00.000Z'),
              cancelledByUserId: 'user_owner',
              cancelReason: 'ملغي',
              createdAt: new Date('2026-06-03T10:00:00.000Z'),
            },
          ],
        ],
      });

      const statement = await service.getCustomerStatement(
        TENANT_ID,
        CUSTOMER_ID,
      );

      expect(statement.party.currentBalance).toBe(7_000);
      expect(statement.entries.map((e) => e.runningBalance)).toEqual([
        10_000, 7_000, 7_000,
      ]);
      expect(statement.entries[2].cancelledAt).not.toBeNull();
    });
  });
});
