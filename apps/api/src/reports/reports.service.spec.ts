import { ROLE_PERMISSIONS } from '@shelf-sync/shared';
import { describe, expect, it, vi } from 'vitest';
import type { AuthContext } from '../auth/auth.types';
import type { DatabaseService } from '../database/database.service';
import { BalanceService } from '../domain/balance.service';
import type { ShiftsService } from '../shifts/shifts.service';
import { ReportsService } from './reports.service';

const TENANT_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const managerAuth: AuthContext = {
  userId: 'manager_1',
  clerkOrgId: 'org_test',
  role: 'manager',
  permissions: new Set(ROLE_PERMISSIONS.manager),
};

describe('ReportsService unit checks', () => {
  it('masks profit and cost fields for managers lacking reports:profit', async () => {
    const balanceService = new BalanceService();
    vi.spyOn(balanceService, 'getTenantSettingsOrThrow').mockResolvedValue({
      tenantId: TENANT_ID,
      timezone: 'Africa/Cairo',
    } as never);
    vi.spyOn(
      balanceService,
      'computeReconciliationSummary',
    ).mockResolvedValue({
      safeBalances: { cash: 10000, wallet: 0, card: 0, total: 10000 },
      totalCustomerReceivables: 0,
      totalSupplierPayables: 0,
      inventoryMismatches: [],
      period: { fromDate: '2026-06-01', toDate: '2026-06-30' },
      profit: {
        netSalesRevenue: 50000,
        taxCollected: 0,
        cogs: 30000,
        grossProfit: 20000,
        operatingExpenses: 5000,
        netProfit: 15000,
      },
    });

    const tx = {
      execute: vi
        .fn()
        .mockResolvedValueOnce({
          rows: [
            {
              invoices_count: '1',
              gross_sales_total: '50000',
              discounts_total: '0',
              tax_total: '0',
              returns_count: '0',
              returns_total: '0',
              collected_sales: '50000',
              refunded_returns: '0',
              credit_issued: '0',
            },
          ],
        })
        .mockResolvedValueOnce({
          rows: [
            {
              product_id: '11111111-1111-4111-8111-111111111111',
              product_name: 'صنف أ',
              minor_unit_label: 'قطعة',
              sold_base_qty: '5',
              revenue: '50000',
              cogs: '30000',
            },
          ],
        })
        .mockResolvedValueOnce({
          rows: [
            {
              active_products_count: '1',
              total_stock_units: '10',
              total_cost_value: '60000',
              total_retail_value: '100000',
              zero_cost_products_count: '0',
              low_stock_count: '0',
            },
          ],
        })
        .mockResolvedValueOnce({ rows: [] }) // lowStock
        .mockResolvedValueOnce({ rows: [] }) // debtors
        .mockResolvedValueOnce({ rows: [] }), // creditors
    };

    const service = new ReportsService(
      {
        withTenant: vi.fn(async (_t: string, fn: (t: unknown) => unknown) =>
          fn(tx),
        ),
      } as unknown as DatabaseService,
      balanceService,
      { getActiveShiftInTx: vi.fn(async () => null) } as unknown as ShiftsService,
    );

    const overview = await service.getOverview(TENANT_ID, managerAuth, {
      fromDate: '2026-06-01',
      toDate: '2026-06-30',
    });

    expect(overview.reconciliation.profit).toBeNull();
    expect(overview.topProducts[0]?.grossProfit).toBeNull();
    // Manager has catalog:manage, so inventory cost valuation is visible
    expect(overview.inventoryValuation.totalCostValue).toBe(60000);
  });
});
