import { randomUUID } from 'node:crypto';
import { ConflictException } from '@nestjs/common';
import {
  POS_PERMISSIONS,
  ROLE_PERMISSIONS,
  todayInputInTz,
} from '@shelf-sync/shared';
import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import type { AuthContext } from '../auth/auth.types';
import { CatalogService } from '../catalog/catalog.service';
import { loadEnv } from '../config/env';
import { BalanceService } from '../domain/balance.service';
import { IdempotencyService } from '../domain/idempotency.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PartiesService } from '../parties/parties.service';
import { ReportsService } from '../reports/reports.service';
import { ReturnsService } from '../returns/returns.service';
import { SafesService } from '../safes/safes.service';
import { SalesService } from '../sales/sales.service';
import { ShiftsService } from '../shifts/shifts.service';
import { StorageService } from '../storage/storage.service';
import { TenantsService } from '../tenants/tenants.service';
import { DatabaseService } from './database.service';
import {
  cashierShifts,
  categories,
  customerPayments,
  customers,
  expenses,
  idempotencyKeys,
  ownerTransactions,
  products,
  safeTransfers,
  saleItems,
  saleReturnItems,
  saleReturns,
  sales,
  suppliers,
  tenants,
  tenantSettings,
  units,
} from './schema';

const shouldRunDbTests = process.env.RUN_DB_TESTS === '1';

function buildAuth(userId: string, role: 'owner' | 'manager'): AuthContext {
  return {
    userId,
    clerkOrgId: 'org_p4_integration',
    role,
    permissions:
      role === 'owner'
        ? new Set(POS_PERMISSIONS)
        : new Set(ROLE_PERMISSIONS.manager),
  };
}

describe.skipIf(!shouldRunDbTests)(
  'Phase 4 live Neon Postgres shifts RLS, Z-Report & reports overview',
  () => {
    it('enforces RLS on cashier_shifts, computes exact Z-Report variance, and reconciles reports', async () => {
      const env = loadEnv();
      const appUserUrl = env.DATABASE_URL_APP_USER;
      expect(
        appUserUrl,
        'DATABASE_URL_APP_USER must be configured when RUN_DB_TESTS=1',
      ).toBeTruthy();

      const dbService = new DatabaseService({ databaseUrl: appUserUrl });
      const db = dbService.getDb();
      const storageService = new StorageService();
      const balanceService = new BalanceService();
      const idempotencyService = new IdempotencyService();
      const notificationsService = new NotificationsService(dbService);
      const tenantsService = new TenantsService(
        dbService,
        balanceService,
        storageService,
      );
      const catalogService = new CatalogService(
        dbService,
        balanceService,
        idempotencyService,
        storageService,
      );
      const partiesService = new PartiesService(
        dbService,
        balanceService,
        idempotencyService,
      );
      const safesService = new SafesService(
        dbService,
        balanceService,
        idempotencyService,
      );
      const salesService = new SalesService(
        dbService,
        balanceService,
        idempotencyService,
        notificationsService,
      );
      const returnsService = new ReturnsService(
        dbService,
        balanceService,
        idempotencyService,
      );
      const shiftsService = new ShiftsService(dbService);
      const reportsService = new ReportsService(
        dbService,
        balanceService,
        shiftsService,
      );

      const suffix = randomUUID().slice(0, 8);
      const ownerAuth = buildAuth(`owner_p4_${suffix}`, 'owner');
      const managerAuth = buildAuth(`manager_p4_${suffix}`, 'manager');
      const today = todayInputInTz('Africa/Cairo');
      const createdTenantIds: string[] = [];

      try {
        // Verify non-bypass app_user
        const roleCheck = await db.execute<{ rolbypassrls: boolean }>(
          sql`SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user`,
        );
        expect(roleCheck.rows[0]?.rolbypassrls).toBe(false);

        const tenantA = await tenantsService.resolveOrProvisionByClerkOrg(
          `org_p4_a_${suffix}`,
          `Phase4 Tenant A ${suffix}`,
        );
        createdTenantIds.push(tenantA.id);

        const tenantB = await tenantsService.resolveOrProvisionByClerkOrg(
          `org_p4_b_${suffix}`,
          `Phase4 Tenant B ${suffix}`,
        );
        createdTenantIds.push(tenantB.id);

        await tenantsService.completeOnboarding(
          tenantA.id,
          {
            shopName: `متجر ورديات أ ${suffix}`,
            businessPreset: 'general_retail',
            timezone: 'Africa/Cairo',
            taxEnabled: false,
            taxRateBps: 0,
          },
          ownerAuth,
        );
        await tenantsService.completeOnboarding(
          tenantB.id,
          {
            shopName: `متجر عزل ب ${suffix}`,
            businessPreset: 'general_retail',
            timezone: 'Africa/Cairo',
          },
          ownerAuth,
        );

        await safesService.updateOpeningBalances(tenantA.id, {
          openingCashBalance: 100_000,
          openingWalletBalance: 0,
          openingCardBalance: 0,
          cardSafeEnabled: false,
        });

        const prodP = await catalogService.createProduct(
          tenantA.id,
          ownerAuth,
          {
            name: `صنف أساسي ${suffix}`,
            minorUnitLabel: 'قطعة',
            minorSellPrice: 10_000,
            unitCost: 5_000,
            lowStockThreshold: 20,
          },
        );
        const prodZ = await catalogService.createProduct(
          tenantA.id,
          ownerAuth,
          {
            name: `صنف بدون تكلفة ${suffix}`,
            minorUnitLabel: 'قطعة',
            minorSellPrice: 2_000,
            unitCost: 0,
          },
        );
        await catalogService.submitOpeningStock(tenantA.id, {
          items: [
            { productId: prodP.id, baseQty: 20, unitCost: 5_000 },
            { productId: prodZ.id, baseQty: 5, unitCost: 0 },
          ],
        });

        const customer = await partiesService.createCustomer(
          tenantA.id,
          { name: `عميل وردية ${suffix}`, openingBalance: 0 },
          ownerAuth,
        );

        // Open shift with 10,000 float
        const shift = await shiftsService.openShift(
          tenantA.id,
          { openingFloat: 10_000, notes: 'بداية الوردية' },
          ownerAuth,
        );
        expect(shift.status).toBe('open');
        expect(shift.expectedCash).toBe(10_000);

        // Duplicate open shift must fail
        await expect(
          shiftsService.openShift(tenantA.id, { openingFloat: 5_000 }, ownerAuth),
        ).rejects.toThrow(ConflictException);

        // RLS isolation check for cashier_shifts
        await dbService.withTenant(tenantB.id, async (tx) => {
          expect(await tx.select().from(cashierShifts)).toHaveLength(0);
        });
        expect(await db.select().from(cashierShifts)).toHaveLength(0);
        await expect(
          dbService.withTenant(tenantB.id, async (tx) => {
            await tx.insert(cashierShifts).values({
              tenantId: tenantA.id,
              cashierUserId: 'intruder',
              status: 'open',
              openingFloat: 0,
            });
          }),
        ).rejects.toThrow();

        // Execute shift transactions:
        // +20,000 cash sale (2 x prodP @ 10,000, COGS 10,000)
        await salesService.createSale(
          tenantA.id,
          {
            date: today,
            items: [{ productId: prodP.id, unitType: 'minor', qty: 2, unitPrice: 10_000 }],
            paidCash: 20_000,
          },
          ownerAuth,
        );

        // +2,000 cash sale (1 x prodZ @ 2,000, COGS 0) -> returned immediately for -2,000 cash
        const zSale = await salesService.createSale(
          tenantA.id,
          {
            date: today,
            items: [{ productId: prodZ.id, unitType: 'minor', qty: 1, unitPrice: 2_000 }],
            paidCash: 2_000,
          },
          ownerAuth,
        );
        await returnsService.createSaleReturn(
          tenantA.id,
          {
            mode: 'invoice',
            saleId: zSale.id,
            date: today,
            items: [{ saleItemId: zSale.items[0]!.id, qty: 1 }],
            refundSafeType: 'cash',
          },
          ownerAuth,
        );

        // +5,000 cash + 5,000 credit partial sale (1 x prodP @ 10,000, COGS 5,000)
        await salesService.createSale(
          tenantA.id,
          {
            customerId: customer.id,
            date: today,
            items: [{ productId: prodP.id, unitType: 'minor', qty: 1, unitPrice: 10_000 }],
            paidCash: 5_000,
          },
          ownerAuth,
        );

        // +3,000 cash customer payment
        await partiesService.createCustomerPayment(
          tenantA.id,
          customer.id,
          { safeType: 'cash', amount: 3_000, date: today },
          ownerAuth,
        );

        // -1,000 cash expense
        await safesService.createExpense(
          tenantA.id,
          { safeType: 'cash', category: 'نثريات', amount: 1_000, date: today },
          ownerAuth,
        );

        // Expected cash = 10,000 + 20,000 + 2,000 + 5,000 + 3,000 - 2,000 - 1,000 = 37,000
        const liveShift = await shiftsService.getActiveShift(
          tenantA.id,
          ownerAuth,
        );
        expect(liveShift?.expectedCash).toBe(37_000);
        expect(liveShift?.cashReturnsTotal).toBe(2_000);
        expect(liveShift?.cashExpensesTotal).toBe(1_000);

        const closedShift = await shiftsService.closeShift(
          tenantA.id,
          shift.id,
          { countedCash: 36_500, closingNotes: 'عجز تجريبي 5 ج.م' },
          ownerAuth,
        );
        expect(closedShift.status).toBe('closed');
        expect(closedShift.expectedCash).toBe(37_000);
        expect(closedShift.varianceAmount).toBe(-500);

        // Verify Dashboard & Reports
        const dashboard = await reportsService.getDashboardSummary(
          tenantA.id,
          ownerAuth,
        );
        expect(dashboard.activeShift).toBeNull();
        expect(dashboard.todaySalesCount).toBe(3);
        expect(dashboard.todaySalesTotal).toBe(32_000);
        // Net revenue = 32,000 - 2,000 = 30,000; COGS = 15,000; gross = 15,000; net = 14,000
        expect(dashboard.todayGrossProfit).toBe(15_000);
        expect(dashboard.todayNetProfit).toBe(14_000);
        expect(dashboard.lowStockCount).toBe(1);

        const ownerOverview = await reportsService.getOverview(
          tenantA.id,
          ownerAuth,
          { fromDate: today, toDate: today },
        );
        expect(ownerOverview.reconciliation.inventoryMismatches).toEqual([]);
        expect(ownerOverview.inventoryValuation.zeroCostProductsCount).toBe(1);
        expect(ownerOverview.reconciliation.profit?.grossProfit).toBe(15_000);
        expect(ownerOverview.reconciliation.profit?.netProfit).toBe(14_000);
        expect(ownerOverview.partiesSummary.totalCustomerReceivables).toBe(2_000);

        const managerOverview = await reportsService.getOverview(
          tenantA.id,
          managerAuth,
          { fromDate: today, toDate: today },
        );
        expect(managerOverview.reconciliation.profit).toBeNull();
        expect(managerOverview.topProducts[0]?.grossProfit).toBeNull();
      } finally {
        for (const tenantId of createdTenantIds) {
          try {
            await dbService.withTenant(tenantId, async (tx) => {
              await tx.delete(cashierShifts).where(eq(cashierShifts.tenantId, tenantId));
              await tx.delete(saleReturnItems).where(eq(saleReturnItems.tenantId, tenantId));
              await tx.delete(saleReturns).where(eq(saleReturns.tenantId, tenantId));
              await tx.delete(saleItems).where(eq(saleItems.tenantId, tenantId));
              await tx.delete(sales).where(eq(sales.tenantId, tenantId));
              await tx.delete(customerPayments).where(eq(customerPayments.tenantId, tenantId));
              await tx.delete(expenses).where(eq(expenses.tenantId, tenantId));
              await tx.delete(ownerTransactions).where(eq(ownerTransactions.tenantId, tenantId));
              await tx.delete(safeTransfers).where(eq(safeTransfers.tenantId, tenantId));
              await tx.delete(idempotencyKeys).where(eq(idempotencyKeys.tenantId, tenantId));
              await tx.delete(customers).where(eq(customers.tenantId, tenantId));
              await tx.delete(suppliers).where(eq(suppliers.tenantId, tenantId));
              await tx.delete(products).where(eq(products.tenantId, tenantId));
              await tx.delete(categories).where(eq(categories.tenantId, tenantId));
              await tx.delete(units).where(eq(units.tenantId, tenantId));
              await tx.delete(tenantSettings).where(eq(tenantSettings.tenantId, tenantId));
            });
          } catch {
            // Ignore cleanup errors
          }
          try {
            await db.delete(tenants).where(eq(tenants.id, tenantId));
          } catch {
            // Ignore cleanup errors
          }
        }
        await dbService.onModuleDestroy();
      }
    }, 180_000);
  },
);
