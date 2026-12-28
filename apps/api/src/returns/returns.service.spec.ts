import { BadRequestException } from '@nestjs/common';
import { POS_PERMISSIONS } from '@shelf-sync/shared';
import { describe, expect, it, vi } from 'vitest';
import type { AuthContext } from '../auth/auth.types';
import type { DatabaseService } from '../database/database.service';
import { BalanceService } from '../domain/balance.service';
import { IdempotencyService } from '../domain/idempotency.service';
import { ReturnsService } from './returns.service';

const TENANT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SALE_ID = '11111111-1111-4111-8111-111111111111';
const SALE_ITEM_ID = '22222222-2222-4222-8222-222222222222';
const PRODUCT_ID = '33333333-3333-4333-8333-333333333333';

const ownerAuth: AuthContext = {
  userId: 'user_owner',
  clerkOrgId: 'org_test',
  role: 'owner',
  permissions: new Set(POS_PERMISSIONS),
};

describe('ReturnsService unit checks', () => {
  it('rejects duplicate saleItemId in the same invoice return request', async () => {
    const balanceService = new BalanceService();
    vi.spyOn(balanceService, 'getTenantSettingsOrThrow').mockResolvedValue({
      tenantId: TENANT_ID,
      timezone: 'Africa/Cairo',
      cardSafeEnabled: false,
    } as never);
    vi.spyOn(balanceService, 'lockSafes').mockResolvedValue();
    vi.spyOn(balanceService, 'lockSale').mockResolvedValue();

    let call = 0;
    const tx = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => {
              call++;
              if (call === 1) return [{ id: SALE_ID, customerId: null }];
              return [
                {
                  id: SALE_ID,
                  invoiceNo: 'INV-000001',
                  customerId: null,
                  customerNameSnapshot: '',
                  cancelledAt: null,
                },
              ];
            },
          }),
        }),
      }),
    };

    const service = new ReturnsService(
      {
        withTenant: vi.fn(async (_t: string, fn: (t: unknown) => unknown) =>
          fn(tx),
        ),
      } as unknown as DatabaseService,
      balanceService,
      new IdempotencyService(),
    );

    await expect(
      service.createSaleReturn(
        TENANT_ID,
        {
          mode: 'invoice',
          saleId: SALE_ID,
          date: '2026-06-01',
          items: [
            { saleItemId: SALE_ITEM_ID, qty: 1 },
            { saleItemId: SALE_ITEM_ID, qty: 1 },
          ],
          refundSafeType: 'cash',
        },
        ownerAuth,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects over-return exceeding remaining returnable quantity', async () => {
    const balanceService = new BalanceService();
    vi.spyOn(balanceService, 'getTenantSettingsOrThrow').mockResolvedValue({
      tenantId: TENANT_ID,
      timezone: 'Africa/Cairo',
      cardSafeEnabled: false,
    } as never);
    vi.spyOn(balanceService, 'lockSafes').mockResolvedValue();
    vi.spyOn(balanceService, 'lockSale').mockResolvedValue();

    let call = 0;
    const tx = {
      select: () => ({
        from: () => ({
          where: () => {
            call++;
            if (call === 1) {
              return { limit: async () => [{ id: SALE_ID, customerId: null }] };
            }
            if (call === 2) {
              return {
                limit: async () => [
                  {
                    id: SALE_ID,
                    invoiceNo: 'INV-000001',
                    customerId: null,
                    customerNameSnapshot: '',
                    cancelledAt: null,
                    subtotal: 10000,
                    discountAmount: 0,
                    taxRateBps: 0,
                    taxAmount: 0,
                    remainingAmount: 0,
                  },
                ],
              };
            }
            if (call === 3) {
              return Promise.resolve([
                {
                  id: SALE_ITEM_ID,
                  productId: PRODUCT_ID,
                  productNameSnapshot: 'صنف اختبار',
                  unitType: 'minor',
                  unitLabelSnapshot: 'قطعة',
                  unitFactor: 1,
                  qty: 2,
                  unitPrice: 5000,
                  unitCostSnapshot: 3000,
                },
              ]);
            }
            if (call === 4) {
              return Promise.resolve([
                { id: 'ret-1', discountShare: 0, taxShare: 0, creditApplied: 0 },
              ]);
            }
            return Promise.resolve([{ saleItemId: SALE_ITEM_ID, qty: 1 }]);
          },
        }),
      }),
    };

    const service = new ReturnsService(
      {
        withTenant: vi.fn(async (_t: string, fn: (t: unknown) => unknown) =>
          fn(tx),
        ),
      } as unknown as DatabaseService,
      balanceService,
      new IdempotencyService(),
    );

    await expect(
      service.createSaleReturn(
        TENANT_ID,
        {
          mode: 'invoice',
          saleId: SALE_ID,
          date: '2026-06-01',
          items: [{ saleItemId: SALE_ITEM_ID, qty: 2 }],
          refundSafeType: 'cash',
        },
        ownerAuth,
      ),
    ).rejects.toThrow('تتجاوز المتاح للإرجاع (1)');
  });
});
