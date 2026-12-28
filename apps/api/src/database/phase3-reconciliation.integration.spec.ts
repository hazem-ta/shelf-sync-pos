import { randomUUID } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import { POS_PERMISSIONS, todayInputInTz } from '@shelf-sync/shared';
import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import type { AuthContext } from '../auth/auth.types';
import { CatalogService } from '../catalog/catalog.service';
import { loadEnv } from '../config/env';
import { BalanceService } from '../domain/balance.service';
import { IdempotencyService } from '../domain/idempotency.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PartiesService } from '../parties/parties.service';
import { PurchasesService } from '../purchases/purchases.service';
import { ReturnsService } from '../returns/returns.service';
import { SafesService } from '../safes/safes.service';
import { SalesService } from '../sales/sales.service';
import { StorageService } from '../storage/storage.service';
import { TenantsService } from '../tenants/tenants.service';
import { DatabaseService } from './database.service';
import {
  categories,
  customerPayments,
  customers,
  expenses,
  idempotencyKeys,
  ownerTransactions,
  products,
  purchaseItems,
  purchaseReturnItems,
  purchaseReturns,
  purchases,
  safeTransfers,
  saleItems,
  saleReturnItems,
  saleReturns,
  sales,
  supplierPayments,
  suppliers,
  tenants,
  tenantSettings,
  units,
} from './schema';

const shouldRunDbTests = process.env.RUN_DB_TESTS === '1';

function buildOwnerAuth(userId = 'user_p3_owner'): AuthContext {
  return {
    userId,
    clerkOrgId: 'org_p3_integration',
    role: 'owner',
    permissions: new Set(POS_PERMISSIONS),
  };
}

describe.skipIf(!shouldRunDbTests)(
  'Phase 3 live Neon Postgres RLS, 5-equation reconciliation & concurrency',
  () => {
    it('passes RLS isolation across all 8 Phase 3 tables, full reconciliation matrix, VAT discount reversal, and concurrency races', async () => {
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
      const purchasesService = new PurchasesService(
        dbService,
        balanceService,
        idempotencyService,
      );
      const returnsService = new ReturnsService(
        dbService,
        balanceService,
        idempotencyService,
      );

      const ownerAuth = buildOwnerAuth();
      const suffix = randomUUID().slice(0, 8);
      const today = todayInputInTz('Africa/Cairo');
      const createdTenantIds: string[] = [];

      try {
        // 0. Verify non-bypass app_user role
        const roleCheck = await db.execute<{ rolbypassrls: boolean }>(
          sql`SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user`,
        );
        expect(roleCheck.rows[0]?.rolbypassrls).toBe(false);

        // 1. Provision Tenant A (matrix, no VAT) & Tenant B (VAT + concurrency)
        const tenantA = await tenantsService.resolveOrProvisionByClerkOrg(
          `org_p3_a_${suffix}`,
          `Phase3 Tenant A ${suffix}`,
        );
        createdTenantIds.push(tenantA.id);

        const tenantB = await tenantsService.resolveOrProvisionByClerkOrg(
          `org_p3_b_${suffix}`,
          `Phase3 Tenant B ${suffix}`,
        );
        createdTenantIds.push(tenantB.id);

        await tenantsService.completeOnboarding(
          tenantA.id,
          {
            shopName: `متجر مطابقة أ ${suffix}`,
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
            shopName: `متجر ضريبة ب ${suffix}`,
            businessPreset: 'general_retail',
            timezone: 'Africa/Cairo',
            taxEnabled: true,
            taxRateBps: 1400, // 14% VAT
          },
          ownerAuth,
        );

        // --- Full 5-Equation Reconciliation Matrix on Tenant A ---
        await safesService.updateOpeningBalances(tenantA.id, {
          openingCashBalance: 100_000,
          openingWalletBalance: 0,
          openingCardBalance: 0,
          cardSafeEnabled: false,
        });

        const productA = await catalogService.createProduct(
          tenantA.id,
          ownerAuth,
          {
            name: `منتج المطابقة ${suffix}`,
            minorUnitLabel: 'قطعة',
            minorSellPrice: 10_000,
            unitCost: 5_000,
            lowStockThreshold: 5,
          },
        );
        await catalogService.submitOpeningStock(tenantA.id, {
          items: [{ productId: productA.id, baseQty: 10, unitCost: 5_000 }],
        });

        const customerA = await partiesService.createCustomer(
          tenantA.id,
          { name: `عميل أ ${suffix}`, openingBalance: 0 },
          ownerAuth,
        );
        const supplierA = await partiesService.createSupplier(tenantA.id, {
          name: `مورد أ ${suffix}`,
          openingBalance: 0,
        });

        // Cash purchase (5 @ 6,000, paid 30,000) -> stock 15, cash 70,000, cost 6,000
        await purchasesService.createPurchase(
          tenantA.id,
          {
            supplierId: supplierA.id,
            date: today,
            items: [
              { productId: productA.id, unitType: 'minor', qty: 5, unitCost: 6_000 },
            ],
            paidCash: 30_000,
          },
          ownerAuth,
        );

        // Partial credit purchase (5 @ 6,000, paid 10,000) -> stock 20, cash 60,000, supplier 20,000
        const creditPurchase = await purchasesService.createPurchase(
          tenantA.id,
          {
            supplierId: supplierA.id,
            date: today,
            items: [
              { productId: productA.id, unitType: 'minor', qty: 5, unitCost: 6_000 },
            ],
            paidCash: 10_000,
          },
          ownerAuth,
        );

        // Supplier payment (15,000) -> cash 45,000, supplier 5,000
        await partiesService.createSupplierPayment(
          tenantA.id,
          supplierA.id,
          { safeType: 'cash', amount: 15_000, date: today },
          ownerAuth,
        );

        // Cash sale (2 @ 10,000, paid 20,000) -> stock 18, cash 65,000
        await salesService.createSale(
          tenantA.id,
          {
            date: today,
            items: [
              { productId: productA.id, unitType: 'minor', qty: 2, unitPrice: 10_000 },
            ],
            paidCash: 20_000,
          },
          ownerAuth,
        );

        // Partial sale (3 @ 10,000, paid 10,000) -> stock 15, cash 75,000, customer 20,000
        const partialSale = await salesService.createSale(
          tenantA.id,
          {
            customerId: customerA.id,
            date: today,
            items: [
              { productId: productA.id, unitType: 'minor', qty: 3, unitPrice: 10_000 },
            ],
            paidCash: 10_000,
          },
          ownerAuth,
        );

        // Customer payment (12,000) -> cash 87,000, customer 8,000
        await partiesService.createCustomerPayment(
          tenantA.id,
          customerA.id,
          { safeType: 'cash', amount: 12_000, date: today },
          ownerAuth,
        );

        // Return on partial sale (1 @ 10,000 against 8,000 outstanding -> credit 8,000, cashRefund 2,000)
        const saleRet = await returnsService.createSaleReturn(
          tenantA.id,
          {
            mode: 'invoice',
            saleId: partialSale.id,
            date: today,
            items: [{ saleItemId: partialSale.items[0]!.id, qty: 1 }],
            refundSafeType: 'cash',
          },
          ownerAuth,
        );
        expect(saleRet.creditApplied).toBe(8_000);
        expect(saleRet.cashRefund).toBe(2_000);

        // Return on credit purchase (2 @ 6,000 against 5,000 outstanding -> credit 5,000, cashRefund 7,000)
        const purRet = await returnsService.createPurchaseReturn(
          tenantA.id,
          {
            mode: 'invoice',
            purchaseId: creditPurchase.id,
            date: today,
            items: [{ purchaseItemId: creditPurchase.items[0]!.id, qty: 2 }],
            refundSafeType: 'cash',
          },
          ownerAuth,
        );
        expect(purRet.creditApplied).toBe(5_000);
        expect(purRet.cashRefund).toBe(7_000);

        // Insufficient stock sale -> aborts cleanly
        await expect(
          salesService.createSale(
            tenantA.id,
            {
              date: today,
              items: [
                { productId: productA.id, unitType: 'minor', qty: 99, unitPrice: 10_000 },
              ],
              paidCash: 990_000,
            },
            ownerAuth,
          ),
        ).rejects.toThrow(BadRequestException);

        // Operating expense (5,000) + Owner withdrawal (50,000) + Owner deposit (100,000)
        await safesService.createExpense(
          tenantA.id,
          { safeType: 'cash', category: 'إيجار', amount: 5_000, date: today },
          ownerAuth,
        );
        await safesService.createOwnerTransaction(
          tenantA.id,
          { type: 'withdrawal', safeType: 'cash', amount: 50_000, date: today },
          ownerAuth,
        );
        await safesService.createOwnerTransaction(
          tenantA.id,
          { type: 'deposit', safeType: 'cash', amount: 100_000, date: today },
          ownerAuth,
        );

        // Verify all 5 equations via computeReconciliationSummary
        const summaryA = await dbService.withTenant(tenantA.id, (tx) =>
          balanceService.computeReconciliationSummary(tx, tenantA.id),
        );
        expect(summaryA.safeBalances.cash).toBe(137_000);
        expect(summaryA.totalCustomerReceivables).toBe(0);
        expect(summaryA.totalSupplierPayables).toBe(0);
        expect(summaryA.inventoryMismatches).toEqual([]);
        expect(summaryA.profit).toEqual({
          netSalesRevenue: 40_000,
          taxCollected: 0,
          cogs: 24_000,
          grossProfit: 16_000,
          operatingExpenses: 5_000,
          netProfit: 11_000,
        });

        const [prodAfterMatrix] = await catalogService.listProducts(
          tenantA.id,
          ownerAuth,
        );
        expect(prodAfterMatrix?.stockQty).toBe(14);

        const custStmt = await partiesService.getCustomerStatement(
          tenantA.id,
          customerA.id,
        );
        expect(custStmt.party.currentBalance).toBe(0);
        expect(custStmt.entries.some((e) => e.type === 'sale')).toBe(true);
        expect(custStmt.entries.some((e) => e.type === 'sale_return')).toBe(true);

        const supStmt = await partiesService.getSupplierStatement(
          tenantA.id,
          supplierA.id,
        );
        expect(supStmt.party.currentBalance).toBe(0);
        expect(supStmt.entries.some((e) => e.type === 'purchase')).toBe(true);
        expect(supStmt.entries.some((e) => e.type === 'purchase_return')).toBe(true);

        // --- RLS Isolation Check across all 8 Phase 3 tables ---
        await dbService.withTenant(tenantB.id, async (tx) => {
          expect(await tx.select().from(sales)).toHaveLength(0);
          expect(await tx.select().from(saleItems)).toHaveLength(0);
          expect(await tx.select().from(purchases)).toHaveLength(0);
          expect(await tx.select().from(purchaseItems)).toHaveLength(0);
          expect(await tx.select().from(saleReturns)).toHaveLength(0);
          expect(await tx.select().from(saleReturnItems)).toHaveLength(0);
          expect(await tx.select().from(purchaseReturns)).toHaveLength(0);
          expect(await tx.select().from(purchaseReturnItems)).toHaveLength(0);
        });

        // Unscoped fails closed
        expect(await db.select().from(sales)).toHaveLength(0);
        expect(await db.select().from(purchases)).toHaveLength(0);
        expect(await db.select().from(saleReturns)).toHaveLength(0);
        expect(await db.select().from(purchaseReturns)).toHaveLength(0);

        // Cross-tenant INSERT blocked by RLS
        await expect(
          dbService.withTenant(tenantB.id, async (tx) => {
            await tx.insert(sales).values({
              tenantId: tenantA.id,
              invoiceNo: 'INTRUSION-1',
              date: today,
              subtotal: 100,
              total: 100,
              paidCash: 100,
              paidTotal: 100,
              remainingAmount: 0,
              createdByUserId: 'intruder',
            });
          }),
        ).rejects.toThrow();

        // --- VAT (14%) + Proportional Discount Return Proof on Tenant B ---
        await safesService.updateOpeningBalances(tenantB.id, {
          openingCashBalance: 200_000,
          openingWalletBalance: 0,
          openingCardBalance: 0,
          cardSafeEnabled: false,
        });
        const prodB = await catalogService.createProduct(tenantB.id, ownerAuth, {
          name: `منتج ضريبي ${suffix}`,
          minorUnitLabel: 'قطعة',
          minorSellPrice: 1_000,
          unitCost: 500,
        });
        await catalogService.submitOpeningStock(tenantB.id, {
          items: [{ productId: prodB.id, baseQty: 10, unitCost: 500 }],
        });

        // Subtotal 3,000, Discount 300 -> Taxable 2,700 -> VAT 14% = 378 -> Total 3,078
        const vatSale = await salesService.createSale(
          tenantB.id,
          {
            date: today,
            items: [
              { productId: prodB.id, unitType: 'minor', qty: 3, unitPrice: 1_000 },
            ],
            discountAmount: 300,
            paidCash: 3_078,
          },
          ownerAuth,
        );
        expect(vatSale.taxAmount).toBe(378);
        expect(vatSale.total).toBe(3_078);

        // Return 1 then remaining 2 -> zero-piastre drift!
        const ret1 = await returnsService.createSaleReturn(
          tenantB.id,
          {
            mode: 'invoice',
            saleId: vatSale.id,
            date: today,
            items: [{ saleItemId: vatSale.items[0]!.id, qty: 1 }],
            refundSafeType: 'cash',
          },
          ownerAuth,
        );
        const ret2 = await returnsService.createSaleReturn(
          tenantB.id,
          {
            mode: 'invoice',
            saleId: vatSale.id,
            date: today,
            items: [{ saleItemId: vatSale.items[0]!.id, qty: 2 }],
            refundSafeType: 'cash',
          },
          ownerAuth,
        );
        expect(ret1.discountShare + ret2.discountShare).toBe(300);
        expect(ret1.taxShare + ret2.taxShare).toBe(378);
        expect(ret1.totalRefund + ret2.totalRefund).toBe(3_078);

        const summaryB = await dbService.withTenant(tenantB.id, (tx) =>
          balanceService.computeReconciliationSummary(tx, tenantB.id),
        );
        expect(summaryB.safeBalances.cash).toBe(200_000);
        expect(summaryB.profit.netSalesRevenue).toBe(0);
        expect(summaryB.profit.taxCollected).toBe(0);
        expect(summaryB.profit.grossProfit).toBe(0);
        expect(summaryB.inventoryMismatches).toEqual([]);

        // --- Concurrency & Idempotency Proofs on Tenant B ---
        const raceProd = await catalogService.createProduct(
          tenantB.id,
          ownerAuth,
          {
            name: `منتج سباق ${suffix}`,
            minorUnitLabel: 'قطعة',
            minorSellPrice: 1_000,
            unitCost: 500,
          },
        );
        await dbService.withTenant(tenantB.id, (tx) =>
          tx
            .update(products)
            .set({ openingStockQty: 5, stockQty: 5 })
            .where(eq(products.id, raceProd.id)),
        );

        // 4 concurrent sales of qty 3 against stock 5 -> exactly 1 succeeds!
        // Tenant B has 14% VAT enabled: 3 * 1,000 = 3,000 + 420 VAT = 3,420 total
        const saleRace = await Promise.allSettled(
          Array.from({ length: 4 }, () =>
            salesService.createSale(
              tenantB.id,
              {
                date: today,
                items: [
                  { productId: raceProd.id, unitType: 'minor', qty: 3, unitPrice: 1_000 },
                ],
                paidCash: 3_420,
              },
              ownerAuth,
            ),
          ),
        );
        const fulfilledSales = saleRace.filter(
          (r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof salesService.createSale>>> =>
            r.status === 'fulfilled',
        );
        expect(fulfilledSales).toHaveLength(1);
        const wonSale = fulfilledSales[0]!.value;

        // 3 concurrent returns of qty 2 on that 3-qty sale -> only 1 succeeds!
        const returnRace = await Promise.allSettled(
          Array.from({ length: 3 }, () =>
            returnsService.createSaleReturn(
              tenantB.id,
              {
                mode: 'invoice',
                saleId: wonSale.id,
                date: today,
                items: [{ saleItemId: wonSale.items[0]!.id, qty: 2 }],
                refundSafeType: 'cash',
              },
              ownerAuth,
            ),
          ),
        );
        expect(returnRace.filter((r) => r.status === 'fulfilled')).toHaveLength(1);

        // 2 concurrent calls with same Idempotency-Key -> creates 1 invoice
        // Tenant B has 14% VAT enabled: 1 * 1,000 = 1,000 + 140 VAT = 1,140 total
        const sharedKey = `sale-idem-${suffix}`;
        const idemSales = await Promise.all(
          Array.from({ length: 2 }, () =>
            salesService.createSale(
              tenantB.id,
              {
                date: today,
                items: [
                  { productId: raceProd.id, unitType: 'minor', qty: 1, unitPrice: 1_000 },
                ],
                paidCash: 1_140,
              },
              ownerAuth,
              sharedKey,
            ),
          ),
        );
        expect(idemSales[0]?.id).toBe(idemSales[1]?.id);
      } finally {
        for (const tenantId of createdTenantIds) {
          try {
            await dbService.withTenant(tenantId, async (tx) => {
              await tx.delete(saleReturnItems).where(eq(saleReturnItems.tenantId, tenantId));
              await tx.delete(saleReturns).where(eq(saleReturns.tenantId, tenantId));
              await tx.delete(saleItems).where(eq(saleItems.tenantId, tenantId));
              await tx.delete(sales).where(eq(sales.tenantId, tenantId));
              await tx.delete(purchaseReturnItems).where(eq(purchaseReturnItems.tenantId, tenantId));
              await tx.delete(purchaseReturns).where(eq(purchaseReturns.tenantId, tenantId));
              await tx.delete(purchaseItems).where(eq(purchaseItems.tenantId, tenantId));
              await tx.delete(purchases).where(eq(purchases.tenantId, tenantId));
              await tx.delete(customerPayments).where(eq(customerPayments.tenantId, tenantId));
              await tx.delete(supplierPayments).where(eq(supplierPayments.tenantId, tenantId));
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
            // Ignore cleanup errors for partial runs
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
