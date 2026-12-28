import { BadRequestException } from '@nestjs/common';
import { POS_PERMISSIONS } from '@shelf-sync/shared';
import { describe, expect, it, vi } from 'vitest';
import type { AuthContext } from '../auth/auth.types';
import type { DatabaseService } from '../database/database.service';
import { BalanceService } from '../domain/balance.service';
import { IdempotencyService } from '../domain/idempotency.service';
import { PurchasesService } from './purchases.service';

const TENANT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SUPPLIER_ID = '11111111-1111-4111-8111-111111111111';
const PRODUCT_ID = '22222222-2222-4222-8222-222222222222';

const ownerAuth: AuthContext = {
  userId: 'user_owner',
  clerkOrgId: 'org_test',
  role: 'owner',
  permissions: new Set(POS_PERMISSIONS),
};

describe('PurchasesService unit checks', () => {
  it('rejects purchase when paid amount exceeds available safe balance', async () => {
    const balanceService = new BalanceService();
    vi.spyOn(balanceService, 'getTenantSettingsOrThrow').mockResolvedValue({
      tenantId: TENANT_ID,
      timezone: 'Africa/Cairo',
      cardSafeEnabled: false,
    } as never);
    vi.spyOn(balanceService, 'lockSafes').mockResolvedValue();
    vi.spyOn(balanceService, 'lockSupplier').mockResolvedValue();
    vi.spyOn(balanceService, 'computeSafeBalances').mockResolvedValue({
      cash: 1000,
      wallet: 0,
      card: 0,
      total: 1000,
    });

    let call = 0;
    const tx = {
      select: () => ({
        from: () => ({
          where: () => {
            call++;
            if (call === 1) {
              return {
                limit: async () => [
                  { id: SUPPLIER_ID, name: 'مورد أ', isActive: true },
                ],
              };
            }
            return Promise.resolve([
              {
                id: PRODUCT_ID,
                name: 'صنف أ',
                company: 'شركة',
                minorUnitLabel: 'قطعة',
                majorUnitLabel: null,
                majorFactor: null,
                isActive: true,
              },
            ]);
          },
        }),
      }),
    };

    const service = new PurchasesService(
      {
        withTenant: vi.fn(async (_t: string, fn: (t: unknown) => unknown) =>
          fn(tx),
        ),
      } as unknown as DatabaseService,
      balanceService,
      new IdempotencyService(),
    );

    await expect(
      service.createPurchase(
        TENANT_ID,
        {
          supplierId: SUPPLIER_ID,
          date: '2026-06-01',
          items: [
            { productId: PRODUCT_ID, unitType: 'minor', qty: 5, unitCost: 1000 },
          ],
          paidCash: 2000,
        },
        ownerAuth,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects cancelling purchase if purchased stock has already been sold', async () => {
    const purchaseId = '33333333-3333-4333-8333-333333333333';
    const balanceService = new BalanceService();
    vi.spyOn(balanceService, 'lockSafes').mockResolvedValue();
    vi.spyOn(balanceService, 'lockSupplier').mockResolvedValue();
    vi.spyOn(balanceService, 'lockPurchase').mockResolvedValue();

    let call = 0;
    const tx = {
      select: () => ({
        from: () => ({
          where: () => {
            call++;
            if (call === 1) {
              return {
                limit: async () => [
                  { id: purchaseId, supplierId: SUPPLIER_ID },
                ],
              };
            }
            if (call === 2) {
              return {
                limit: async () => [
                  {
                    id: purchaseId,
                    supplierId: SUPPLIER_ID,
                    remainingAmount: 0,
                    cancelledAt: null,
                  },
                ],
              };
            }
            if (call === 3) {
              return { limit: async () => [] }; // no active returns
            }
            return Promise.resolve([
              {
                productId: PRODUCT_ID,
                productNameSnapshot: 'صنف أ',
                baseQty: 10,
              },
            ]);
          },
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

    const service = new PurchasesService(
      {
        withTenant: vi.fn(async (_t: string, fn: (t: unknown) => unknown) =>
          fn(tx),
        ),
      } as unknown as DatabaseService,
      balanceService,
      new IdempotencyService(),
    );

    await expect(
      service.cancelPurchase(TENANT_ID, purchaseId, { reason: 'خطأ' }, ownerAuth),
    ).rejects.toThrow('قد تم بيعه أو إرجاعه بالفعل');
  });
});
