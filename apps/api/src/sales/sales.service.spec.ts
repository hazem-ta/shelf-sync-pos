import { BadRequestException } from '@nestjs/common';
import { POS_PERMISSIONS, ROLE_PERMISSIONS } from '@shelf-sync/shared';
import { describe, expect, it, vi } from 'vitest';
import type { AuthContext } from '../auth/auth.types';
import type { DatabaseService } from '../database/database.service';
import { BalanceService } from '../domain/balance.service';
import { IdempotencyService } from '../domain/idempotency.service';
import type { NotificationsService } from '../notifications/notifications.service';
import { SalesService } from './sales.service';

const TENANT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PRODUCT_ID = '11111111-1111-4111-8111-111111111111';

const ownerAuth: AuthContext = {
  userId: 'user_owner',
  clerkOrgId: 'org_test',
  role: 'owner',
  permissions: new Set(POS_PERMISSIONS),
};

const cashierAuth: AuthContext = {
  userId: 'user_cashier',
  clerkOrgId: 'org_test',
  role: 'cashier',
  permissions: new Set(ROLE_PERMISSIONS.cashier),
};

function makeProduct() {
  return {
    id: PRODUCT_ID,
    tenantId: TENANT_ID,
    name: 'سلك نحاس',
    company: 'السويدي',
    minorUnitLabel: 'متر',
    majorUnitLabel: 'لفة',
    majorFactor: 100,
    minorSellPrice: 1500,
    majorSellPrice: 145000,
    unitCost: 1000,
    stockQty: 50,
    isActive: true,
  };
}

describe('SalesService unit checks', () => {
  it('rejects credit sale without customer before touching stock', async () => {
    const balanceService = new BalanceService();
    vi.spyOn(balanceService, 'getTenantSettingsOrThrow').mockResolvedValue({
      tenantId: TENANT_ID,
      timezone: 'Africa/Cairo',
      taxEnabled: false,
      taxRateBps: 0,
      cardSafeEnabled: false,
    } as never);
    vi.spyOn(balanceService, 'lockSafes').mockResolvedValue();

    const updateSpy = vi.fn();
    const tx = {
      select: () => ({
        from: () => ({
          where: async () => [makeProduct()],
        }),
      }),
      update: updateSpy,
    };

    const dbService = {
      withTenant: vi.fn(async (_t: string, fn: (t: unknown) => unknown) =>
        fn(tx),
      ),
    } as unknown as DatabaseService;

    const service = new SalesService(
      dbService,
      balanceService,
      new IdempotencyService(),
      {} as NotificationsService,
    );

    await expect(
      service.createSale(
        TENANT_ID,
        {
          customerId: null,
          date: '2026-06-01',
          items: [
            { productId: PRODUCT_ID, unitType: 'minor', qty: 2, unitPrice: 1500 },
          ],
          paidCash: 1000,
        },
        ownerAuth,
      ),
    ).rejects.toThrow(BadRequestException);

    expect(updateSpy).not.toHaveBeenCalled();
  });

  it('aborts cleanly on insufficient stock and masks cost snapshot for cashiers', async () => {
    const balanceService = new BalanceService();
    vi.spyOn(balanceService, 'getTenantSettingsOrThrow').mockResolvedValue({
      tenantId: TENANT_ID,
      timezone: 'Africa/Cairo',
      taxEnabled: false,
      taxRateBps: 0,
      cardSafeEnabled: false,
    } as never);
    vi.spyOn(balanceService, 'lockSafes').mockResolvedValue();

    const txInsufficient = {
      select: () => ({
        from: () => ({
          where: async () => [makeProduct()],
        }),
      }),
      update: () => ({
        set: () => ({
          where: () => ({
            returning: async () => [],
          }),
        }),
      }),
    };

    const dbInsufficient = {
      withTenant: vi.fn(async (_t: string, fn: (t: unknown) => unknown) =>
        fn(txInsufficient),
      ),
    } as unknown as DatabaseService;

    const service = new SalesService(
      dbInsufficient,
      balanceService,
      new IdempotencyService(),
      {} as NotificationsService,
    );

    await expect(
      service.createSale(
        TENANT_ID,
        {
          date: '2026-06-01',
          items: [
            { productId: PRODUCT_ID, unitType: 'minor', qty: 5, unitPrice: 1500 },
          ],
          paidCash: 7500,
        },
        cashierAuth,
      ),
    ).rejects.toThrow('المخزون غير كافٍ');

    // Verify cost snapshot hidden for cashier on successful read
    const saleId = '22222222-2222-4222-8222-222222222222';
    const now = new Date();
    let callIdx = 0;
    const txRead = {
      select: () => ({
        from: () => ({
          where: () => {
            callIdx++;
            if (callIdx === 1) {
              return {
                limit: async () => [
                  {
                    id: saleId,
                    invoiceNo: 'INV-000001',
                    customerId: null,
                    customerNameSnapshot: '',
                    date: '2026-06-01',
                    subtotal: 1500,
                    discountAmount: 0,
                    taxRateBps: 0,
                    taxAmount: 0,
                    total: 1500,
                    paidCash: 1500,
                    paidWallet: 0,
                    paidCard: 0,
                    paidTotal: 1500,
                    remainingAmount: 0,
                    notes: '',
                    createdByUserId: 'user_cashier',
                    cancelledAt: null,
                    cancelReason: null,
                    createdAt: now,
                  },
                ],
              };
            }
            if (callIdx === 2) {
              return {
                orderBy: async () => [
                  {
                    id: '33333333-3333-4333-8333-333333333333',
                    saleId,
                    productId: PRODUCT_ID,
                    productNameSnapshot: 'سلك نحاس',
                    productCompanySnapshot: 'السويدي',
                    unitType: 'minor',
                    unitLabelSnapshot: 'متر',
                    unitFactor: 1,
                    qty: 1,
                    baseQty: 1,
                    unitPrice: 1500,
                    lineTotal: 1500,
                    unitCostSnapshot: 1000,
                  },
                ],
              };
            }
            return { orderBy: async () => [] };
          },
        }),
      }),
    };

    const readService = new SalesService(
      {
        withTenant: vi.fn(async (_t: string, fn: (t: unknown) => unknown) =>
          fn(txRead),
        ),
      } as unknown as DatabaseService,
      balanceService,
      new IdempotencyService(),
      {} as NotificationsService,
    );

    const detail = await readService.getSaleById(TENANT_ID, cashierAuth, saleId);
    expect(detail.items[0]?.unitCostSnapshot).toBeNull();
  });
});
