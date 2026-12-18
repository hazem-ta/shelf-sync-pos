import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { POS_PERMISSIONS, todayInputInTz } from '@shelf-sync/shared';
import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import type { AuthContext } from '../auth/auth.types';
import { CatalogService } from '../catalog/catalog.service';
import { loadEnv } from '../config/env';
import { BalanceService } from '../domain/balance.service';
import { IdempotencyService } from '../domain/idempotency.service';
import { PartiesService } from '../parties/parties.service';
import { SafesService } from '../safes/safes.service';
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
  safeTransfers,
  supplierPayments,
  suppliers,
  tenants,
  tenantSettings,
  units,
} from './schema';

const shouldRunDbTests = process.env.RUN_DB_TESTS === '1';

function buildOwnerAuth(userId = 'user_integration_owner'): AuthContext {
  return {
    userId,
    clerkOrgId: 'org_integration',
    role: 'owner',
    permissions: new Set(POS_PERMISSIONS),
  };
}

describe.skipIf(!shouldRunDbTests)(
  'Phase 2 live Neon Postgres RLS, advisory locks, and idempotency',
  () => {
    it('enforces RLS across all 11 tables, serializes concurrent races, and protects non-negative cancellations', async () => {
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

      const ownerAuth = buildOwnerAuth();
      const suffix = randomUUID().slice(0, 8);
      const today = todayInputInTz('Africa/Cairo');
      const createdTenantIds: string[] = [];

      try {
        // 0. Verify non-bypass app_user role
        const roleCheck = await db.execute<{
          current_user: string;
          rolbypassrls: boolean;
        }>(
          sql`SELECT current_user, rolbypassrls FROM pg_roles WHERE rolname = current_user`,
        );
        expect(roleCheck.rows[0]?.rolbypassrls).toBe(false);

        // 1. Provision Tenant A and Tenant B
        const tenantA = await tenantsService.resolveOrProvisionByClerkOrg(
          `org_p2_a_${suffix}`,
          `Phase2 Tenant A ${suffix}`,
        );
        createdTenantIds.push(tenantA.id);

        const tenantB = await tenantsService.resolveOrProvisionByClerkOrg(
          `org_p2_b_${suffix}`,
          `Phase2 Tenant B ${suffix}`,
        );
        createdTenantIds.push(tenantB.id);

        await tenantsService.completeOnboarding(
          tenantA.id,
          {
            shopName: `متجر أ ${suffix}`,
            businessPreset: 'electrical_hardware',
            timezone: 'Africa/Cairo',
          },
          ownerAuth,
        );
        await tenantsService.completeOnboarding(
          tenantB.id,
          {
            shopName: `متجر ب ${suffix}`,
            businessPreset: 'general_retail',
            timezone: 'Africa/Cairo',
          },
          ownerAuth,
        );

        // Seed opening cash balance 10,000 piastres (100.00 EGP) for Tenant A
        await safesService.updateOpeningBalances(tenantA.id, {
          openingCashBalance: 10_000,
          openingWalletBalance: 5_000,
          openingCardBalance: 0,
          cardSafeEnabled: false,
        });

        // Populate Tenant A catalog, parties, and safe records
        const productA = await catalogService.createProduct(
          tenantA.id,
          ownerAuth,
          {
            name: `سلك نحاس ${suffix}`,
            minorUnitLabel: 'متر',
            majorUnitLabel: 'لفة',
            majorFactor: 100,
            minorSellPrice: 1_500,
            majorSellPrice: 145_000,
            unitCost: 1_000,
            lowStockThreshold: 20,
          },
        );

        const customerA = await partiesService.createCustomer(
          tenantA.id,
          {
            name: `عميل اختبار ${suffix}`,
            phone: `010${Math.floor(10000000 + Math.random() * 89999999)}`,
            openingBalance: 10_000,
          },
          ownerAuth,
        );

        const supplierA = await partiesService.createSupplier(tenantA.id, {
          name: `مورد اختبار ${suffix}`,
          openingBalance: 8_000,
        });

        await partiesService.createSupplierPayment(
          tenantA.id,
          supplierA.id,
          {
            safeType: 'wallet',
            amount: 1_000,
            date: today,
            notes: 'دفعة أولى',
          },
          ownerAuth,
          `sup-pay-${suffix}`,
        );

        await safesService.createTransfer(
          tenantA.id,
          {
            fromSafeType: 'wallet',
            toSafeType: 'cash',
            amount: 500,
            date: today,
            notes: 'تحويل تجربة',
          },
          ownerAuth,
          `xfer-${suffix}`,
        );
        // Cancel that transfer immediately so Tenant A cash returns to 10,000 before concurrency tests
        const summaryBefore = await safesService.getSummary(
          tenantA.id,
          ownerAuth,
        );
        expect(summaryBefore.transfers).toHaveLength(1);
        await safesService.cancelTransfer(
          tenantA.id,
          summaryBefore.transfers[0]!.id,
          { reason: 'إرجاع قبل اختبار التزامن' },
          ownerAuth,
        );

        await safesService.createOwnerTransaction(
          tenantA.id,
          {
            type: 'deposit',
            safeType: 'wallet',
            amount: 1_000,
            date: today,
            notes: 'إيداع تجربة',
          },
          ownerAuth,
          `own-${suffix}`,
        );

        // 2. RLS Isolation check across all 11 new tables
        // Create 1 active expense in Tenant A (from wallet so cash stays 10,000)
        await safesService.createExpense(
          tenantA.id,
          {
            safeType: 'wallet',
            category: 'ضيافة ونثريات',
            amount: 200,
            date: today,
          },
          ownerAuth,
          `exp-rls-${suffix}`,
        );
        await partiesService.createCustomerPayment(
          tenantA.id,
          customerA.id,
          {
            safeType: 'wallet',
            amount: 100,
            date: today,
          },
          ownerAuth,
          `cust-pay-rls-${suffix}`,
        );
        // Cancel the 100 wallet customer payment so customerA returns to 10,000
        const custStmtBefore = await partiesService.getCustomerStatement(
          tenantA.id,
          customerA.id,
        );
        const rlsPayEntry = custStmtBefore.entries.find(
          (e) => e.type === 'payment',
        )!;
        await partiesService.cancelCustomerPayment(
          tenantA.id,
          customerA.id,
          rlsPayEntry.id,
          { reason: 'reset for concurrency' },
          ownerAuth,
        );

        // Inside Tenant B context: must see 0 rows from Tenant A's newly created records
        await dbService.withTenant(tenantB.id, async (tx) => {
          const bProducts = await tx.select().from(products);
          const bCustomers = await tx.select().from(customers);
          const bSuppliers = await tx.select().from(suppliers);
          const bCustPays = await tx.select().from(customerPayments);
          const bSupPays = await tx.select().from(supplierPayments);
          const bExpenses = await tx.select().from(expenses);
          const bOwnerTxs = await tx.select().from(ownerTransactions);
          const bTransfers = await tx.select().from(safeTransfers);
          const bIdem = await tx.select().from(idempotencyKeys);

          expect(bProducts).toHaveLength(0);
          expect(bCustomers).toHaveLength(0);
          expect(bSuppliers).toHaveLength(0);
          expect(bCustPays).toHaveLength(0);
          expect(bSupPays).toHaveLength(0);
          expect(bExpenses).toHaveLength(0);
          expect(bOwnerTxs).toHaveLength(0);
          expect(bTransfers).toHaveLength(0);
          expect(bIdem).toHaveLength(0);
        });

        // Unscoped query without app.current_tenant_id must fail closed (0 rows)
        expect(await db.select().from(products)).toHaveLength(0);
        expect(await db.select().from(customers)).toHaveLength(0);
        expect(await db.select().from(suppliers)).toHaveLength(0);
        expect(await db.select().from(expenses)).toHaveLength(0);
        expect(await db.select().from(categories)).toHaveLength(0);
        expect(await db.select().from(units)).toHaveLength(0);

        // Cross-tenant INSERT from Tenant B context targeting Tenant A must fail
        await expect(
          dbService.withTenant(tenantB.id, async (tx) => {
            await tx.insert(customers).values({
              tenantId: tenantA.id,
              name: 'Cross tenant intrusion',
              normalizedName: 'cross tenant intrusion',
            });
          }),
        ).rejects.toThrow();

        // 3. Advisory Lock Concurrency Proof: 5 x 6,000 expense against 10,000 cash
        const expenseRace = await Promise.allSettled(
          Array.from({ length: 5 }, (_, idx) =>
            safesService.createExpense(
              tenantA.id,
              {
                safeType: 'cash',
                category: 'صيانة',
                amount: 6_000,
                date: today,
                notes: `سباق مصروف ${idx}`,
              },
              ownerAuth,
            ),
          ),
        );
        const expenseFulfilled = expenseRace.filter(
          (r) => r.status === 'fulfilled',
        );
        const expenseRejected = expenseRace.filter(
          (r): r is PromiseRejectedResult => r.status === 'rejected',
        );
        expect(expenseFulfilled).toHaveLength(1);
        expect(expenseRejected).toHaveLength(4);
        for (const rej of expenseRejected) {
          expect(rej.reason).toBeInstanceOf(BadRequestException);
        }

        const summaryAfterExpenseRace = await safesService.getSummary(
          tenantA.id,
          ownerAuth,
        );
        expect(summaryAfterExpenseRace.balances.cash).toBe(4_000);

        // 4. Advisory Lock Concurrency Proof: 3 x 7,000 customer payment against 10,000 balance
        const paymentRace = await Promise.allSettled(
          Array.from({ length: 3 }, (_, idx) =>
            partiesService.createCustomerPayment(
              tenantA.id,
              customerA.id,
              {
                safeType: 'cash',
                amount: 7_000,
                date: today,
                notes: `سباق تحصيل ${idx}`,
              },
              ownerAuth,
            ),
          ),
        );
        expect(
          paymentRace.filter((r) => r.status === 'fulfilled'),
        ).toHaveLength(1);
        expect(
          paymentRace.filter((r) => r.status === 'rejected'),
        ).toHaveLength(2);

        const stmtAfterRace = await partiesService.getCustomerStatement(
          tenantA.id,
          customerA.id,
        );
        expect(stmtAfterRace.party.currentBalance).toBe(3_000);

        const summaryAfterPaymentRace = await safesService.getSummary(
          tenantA.id,
          ownerAuth,
        );
        expect(summaryAfterPaymentRace.balances.cash).toBe(11_000);

        // 5. Advisory Lock Concurrency Proof: 3 concurrent submitOpeningStock calls
        const openingRace = await Promise.allSettled(
          Array.from({ length: 3 }, () =>
            catalogService.submitOpeningStock(tenantA.id, {
              items: [
                {
                  productId: productA.id,
                  baseQty: 250,
                  unitCost: 1_100,
                },
              ],
            }),
          ),
        );
        const openingFulfilled = openingRace.filter(
          (r) => r.status === 'fulfilled',
        );
        const openingRejected = openingRace.filter(
          (r): r is PromiseRejectedResult => r.status === 'rejected',
        );
        expect(openingFulfilled).toHaveLength(1);
        expect(openingRejected).toHaveLength(2);
        for (const rej of openingRejected) {
          expect(rej.reason).toBeInstanceOf(ConflictException);
        }

        const [productAfterOpening] = await catalogService.listProducts(
          tenantA.id,
          ownerAuth,
          {},
        );
        expect(productAfterOpening?.openingStockQty).toBe(250);
        expect(productAfterOpening?.stockQty).toBe(250);

        // 6. Idempotency Race Proof: 2 concurrent calls with same Idempotency-Key + same payload
        const sharedKey = `idem-race-${suffix}`;
        const idemResults = await Promise.all(
          Array.from({ length: 2 }, () =>
            safesService.createExpense(
              tenantA.id,
              {
                safeType: 'cash',
                category: 'نقل ومشال',
                amount: 1_000,
                date: today,
                notes: 'اختبار منع التكرار',
              },
              ownerAuth,
              sharedKey,
            ),
          ),
        );
        expect(idemResults[0]?.id).toBe(idemResults[1]?.id);

        const summaryAfterIdem = await safesService.getSummary(
          tenantA.id,
          ownerAuth,
        );
        expect(summaryAfterIdem.balances.cash).toBe(10_000);

        // Same key with different payload -> ConflictException
        await expect(
          safesService.createExpense(
            tenantA.id,
            {
              safeType: 'cash',
              category: 'نقل ومشال',
              amount: 2_000,
              date: today,
            },
            ownerAuth,
            sharedKey,
          ),
        ).rejects.toThrow(ConflictException);

        // 7. Soft-Cancellation Non-Negative Guard Proof on Tenant B (starts at 0 cash)
        const depositTx = await safesService.createOwnerTransaction(
          tenantB.id,
          {
            type: 'deposit',
            safeType: 'cash',
            amount: 10_000,
            date: today,
            notes: 'إيداع المالك',
          },
          ownerAuth,
        );
        const expenseTx = await safesService.createExpense(
          tenantB.id,
          {
            safeType: 'cash',
            category: 'إيجار',
            amount: 7_000,
            date: today,
            notes: 'مصروف إيجار',
          },
          ownerAuth,
        );

        // Balance is 3,000 -> cancelling +10,000 deposit must fail
        await expect(
          safesService.cancelOwnerTransaction(
            tenantB.id,
            depositTx.id,
            { reason: 'محاولة إلغاء غير صالحة' },
            ownerAuth,
          ),
        ).rejects.toThrow(BadRequestException);

        // Cancel the 7,000 expense -> balance becomes 10,000 -> cancelling deposit succeeds -> balance 0
        await safesService.cancelExpense(
          tenantB.id,
          expenseTx.id,
          { reason: 'إلغاء المصروف أولاً' },
          ownerAuth,
        );
        await safesService.cancelOwnerTransaction(
          tenantB.id,
          depositTx.id,
          { reason: 'إلغاء الإيداع بعد استرداد الرصيد' },
          ownerAuth,
        );

        const summaryBFinal = await safesService.getSummary(
          tenantB.id,
          ownerAuth,
        );
        expect(summaryBFinal.balances.cash).toBe(0);
      } finally {
        for (const tenantId of createdTenantIds) {
          try {
            await dbService.withTenant(tenantId, async (tx) => {
              await tx
                .delete(customerPayments)
                .where(eq(customerPayments.tenantId, tenantId));
              await tx
                .delete(supplierPayments)
                .where(eq(supplierPayments.tenantId, tenantId));
              await tx.delete(expenses).where(eq(expenses.tenantId, tenantId));
              await tx
                .delete(ownerTransactions)
                .where(eq(ownerTransactions.tenantId, tenantId));
              await tx
                .delete(safeTransfers)
                .where(eq(safeTransfers.tenantId, tenantId));
              await tx
                .delete(idempotencyKeys)
                .where(eq(idempotencyKeys.tenantId, tenantId));
              await tx
                .delete(customers)
                .where(eq(customers.tenantId, tenantId));
              await tx
                .delete(suppliers)
                .where(eq(suppliers.tenantId, tenantId));
              await tx.delete(products).where(eq(products.tenantId, tenantId));
              await tx
                .delete(categories)
                .where(eq(categories.tenantId, tenantId));
              await tx.delete(units).where(eq(units.tenantId, tenantId));
              await tx
                .delete(tenantSettings)
                .where(eq(tenantSettings.tenantId, tenantId));
            });
          } catch {
            // Ignore cleanup errors for partially created tenant records
          }
          try {
            await db.delete(tenants).where(eq(tenants.id, tenantId));
          } catch {
            // Ignore cleanup errors
          }
        }
        await dbService.onModuleDestroy();
      }
    }, 120_000);
  },
);
