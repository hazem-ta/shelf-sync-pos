import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import {
  type DashboardSummaryResponse,
  isValidDateInput,
  type LowStockReportRow,
  type PartyBalanceRank,
  type ReportsOverviewResponse,
  type SaleResponse,
  todayInputInTz,
  type TopProductReportRow,
} from '@shelf-sync/shared';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import type { AuthContext } from '../auth/auth.types';
import { DatabaseService } from '../database/database.service';
import { parsePgBigInt } from '../database/pg-helpers';
import { type SaleRow, sales } from '../database/schema';
import { BalanceService } from '../domain/balance.service';
import { ShiftsService } from '../shifts/shifts.service';

export interface ReportsDateRange {
  fromDate?: string;
  toDate?: string;
}

function formatSaleRow(row: SaleRow): SaleResponse {
  return {
    id: row.id,
    invoiceNo: row.invoiceNo,
    customerId: row.customerId ?? null,
    customerNameSnapshot: row.customerNameSnapshot,
    date: row.date,
    subtotal: parsePgBigInt(row.subtotal),
    discountAmount: parsePgBigInt(row.discountAmount),
    taxRateBps: row.taxRateBps,
    taxAmount: parsePgBigInt(row.taxAmount),
    total: parsePgBigInt(row.total),
    paidCash: parsePgBigInt(row.paidCash),
    paidWallet: parsePgBigInt(row.paidWallet),
    paidCard: parsePgBigInt(row.paidCard),
    paidTotal: parsePgBigInt(row.paidTotal),
    remainingAmount: parsePgBigInt(row.remainingAmount),
    notes: row.notes,
    createdByUserId: row.createdByUserId,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    cancelReason: row.cancelReason ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

@Injectable()
export class ReportsService {
  constructor(
    @Inject(DatabaseService) private readonly databaseService: DatabaseService,
    @Inject(BalanceService) private readonly balanceService: BalanceService,
    @Inject(ShiftsService) private readonly shiftsService: ShiftsService,
  ) {}

  async getDashboardSummary(
    tenantId: string,
    auth: AuthContext,
  ): Promise<DashboardSummaryResponse> {
    const canViewSafes = auth.permissions.has('safes:expenses');
    const canViewCustomers = auth.permissions.has('parties:read');
    const canViewSuppliers = auth.permissions.has('parties:manage');
    const canViewProfit = auth.permissions.has('reports:profit');

    return this.databaseService.withTenant(tenantId, async (tx) => {
      const settings = await this.balanceService.getTenantSettingsOrThrow(
        tx,
        tenantId,
      );
      const todayDate = todayInputInTz(settings.timezone);

      const kpiResult = await tx.execute<{
        today_sales_count: string;
        today_sales_total: string;
        today_collected_total: string;
        today_credit_total: string;
        low_stock_count: string;
        total_products_count: string;
      }>(sql`
        WITH
          s_agg AS (
            SELECT
              COUNT(*) AS today_sales_count,
              COALESCE(SUM(s.total), 0) AS today_sales_total,
              COALESCE(SUM(s.paid_total), 0) AS today_collected_total,
              COALESCE(SUM(s.remaining_amount), 0) AS today_credit_total
            FROM sales s
            WHERE s.tenant_id = ${tenantId}
              AND s.cancelled_at IS NULL
              AND s.date = ${todayDate}
          ),
          p_agg AS (
            SELECT
              COUNT(*) FILTER (WHERE p.low_stock_threshold > 0 AND p.stock_qty <= p.low_stock_threshold) AS low_stock_count,
              COUNT(*) AS total_products_count
            FROM products p
            WHERE p.tenant_id = ${tenantId} AND p.is_active = true
          )
        SELECT
          s_agg.today_sales_count::bigint::text AS today_sales_count,
          s_agg.today_sales_total::bigint::text AS today_sales_total,
          s_agg.today_collected_total::bigint::text AS today_collected_total,
          s_agg.today_credit_total::bigint::text AS today_credit_total,
          p_agg.low_stock_count::bigint::text AS low_stock_count,
          p_agg.total_products_count::bigint::text AS total_products_count
        FROM s_agg
        CROSS JOIN p_agg
      `);

      const kpi = kpiResult.rows[0];

      const recentSaleRows = await tx
        .select()
        .from(sales)
        .where(and(eq(sales.tenantId, tenantId), isNull(sales.cancelledAt)))
        .orderBy(desc(sales.date), desc(sales.createdAt))
        .limit(5);

      const activeShift = await this.shiftsService.getActiveShiftInTx(
        tx,
        tenantId,
        auth.userId,
      );

      const safeBalances = canViewSafes
        ? await this.balanceService.computeSafeBalances(tx, tenantId)
        : null;

      let totalCustomerReceivables: number | null = null;
      if (canViewCustomers) {
        const custMap = await this.balanceService.computeCustomerBalancesMap(
          tx,
          tenantId,
        );
        totalCustomerReceivables = 0;
        for (const v of custMap.values()) totalCustomerReceivables += v;
      }

      let totalSupplierPayables: number | null = null;
      if (canViewSuppliers) {
        const supMap = await this.balanceService.computeSupplierBalancesMap(
          tx,
          tenantId,
        );
        totalSupplierPayables = 0;
        for (const v of supMap.values()) totalSupplierPayables += v;
      }

      let todayGrossProfit: number | null = null;
      let todayNetProfit: number | null = null;
      if (canViewProfit) {
        const todayProfit = await this.balanceService.computeProfitSummary(
          tx,
          tenantId,
          {
            fromDate: todayDate,
            toDate: todayDate,
          },
        );
        todayGrossProfit = todayProfit.grossProfit;
        todayNetProfit = todayProfit.netProfit;
      }

      return {
        todayDate,
        todaySalesCount: parsePgBigInt(kpi?.today_sales_count),
        todaySalesTotal: parsePgBigInt(kpi?.today_sales_total),
        todayCollectedTotal: parsePgBigInt(kpi?.today_collected_total),
        todayCreditTotal: parsePgBigInt(kpi?.today_credit_total),
        lowStockCount: parsePgBigInt(kpi?.low_stock_count),
        totalProductsCount: parsePgBigInt(kpi?.total_products_count),
        activeShift,
        recentSales: recentSaleRows.map(formatSaleRow),
        safeBalances,
        totalCustomerReceivables,
        totalSupplierPayables,
        todayGrossProfit,
        todayNetProfit,
      };
    });
  }

  async getOverview(
    tenantId: string,
    auth: AuthContext,
    range: ReportsDateRange = {},
  ): Promise<ReportsOverviewResponse> {
    const canViewProfit = auth.permissions.has('reports:profit');
    const canViewCost =
      canViewProfit || auth.permissions.has('catalog:manage');

    return this.databaseService.withTenant(tenantId, async (tx) => {
      const settings = await this.balanceService.getTenantSettingsOrThrow(
        tx,
        tenantId,
      );
      const today = todayInputInTz(settings.timezone);
      const fromDate = range.fromDate?.trim() || `${today.slice(0, 7)}-01`;
      const toDate = range.toDate?.trim() || today;

      if (!isValidDateInput(fromDate) || !isValidDateInput(toDate)) {
        throw new BadRequestException('نطاق التاريخ غير صالح');
      }
      if (fromDate > toDate) {
        throw new BadRequestException(
          'تاريخ البداية لا يمكن أن يكون بعد تاريخ النهاية',
        );
      }

      const salesSummaryRes = await tx.execute<{
        invoices_count: string;
        gross_sales_total: string;
        discounts_total: string;
        tax_total: string;
        returns_count: string;
        returns_total: string;
        collected_sales: string;
        refunded_returns: string;
        credit_issued: string;
      }>(sql`
        WITH
          s_agg AS (
            SELECT
              COUNT(*) AS invoices_count,
              COALESCE(SUM(s.total), 0) AS gross_sales_total,
              COALESCE(SUM(s.discount_amount), 0) AS discounts_total,
              COALESCE(SUM(s.tax_amount), 0) AS tax_total,
              COALESCE(SUM(s.paid_total), 0) AS collected_sales,
              COALESCE(SUM(s.remaining_amount), 0) AS credit_issued
            FROM sales s
            WHERE s.tenant_id = ${tenantId}
              AND s.cancelled_at IS NULL
              AND s.date >= ${fromDate}
              AND s.date <= ${toDate}
          ),
          sr_agg AS (
            SELECT
              COUNT(*) AS returns_count,
              COALESCE(SUM(sr.total_refund), 0) AS returns_total,
              COALESCE(SUM(sr.cash_refund), 0) AS refunded_returns
            FROM sale_returns sr
            WHERE sr.tenant_id = ${tenantId}
              AND sr.cancelled_at IS NULL
              AND sr.date >= ${fromDate}
              AND sr.date <= ${toDate}
          )
        SELECT
          s_agg.invoices_count::bigint::text AS invoices_count,
          s_agg.gross_sales_total::bigint::text AS gross_sales_total,
          s_agg.discounts_total::bigint::text AS discounts_total,
          s_agg.tax_total::bigint::text AS tax_total,
          sr_agg.returns_count::bigint::text AS returns_count,
          sr_agg.returns_total::bigint::text AS returns_total,
          s_agg.collected_sales::bigint::text AS collected_sales,
          sr_agg.refunded_returns::bigint::text AS refunded_returns,
          s_agg.credit_issued::bigint::text AS credit_issued
        FROM s_agg
        CROSS JOIN sr_agg
      `);
      const ss = salesSummaryRes.rows[0];

      const topProductsRes = await tx.execute<{
        product_id: string;
        product_name: string;
        minor_unit_label: string;
        sold_base_qty: string;
        revenue: string;
        cogs: string;
      }>(sql`
        WITH
          sold AS (
            SELECT
              si.product_id,
              SUM(si.base_qty) AS qty,
              SUM(si.line_total) AS revenue,
              SUM(si.base_qty::bigint * si.unit_cost_snapshot) AS cogs
            FROM sale_items si
            INNER JOIN sales s ON s.id = si.sale_id
            WHERE si.tenant_id = ${tenantId}
              AND s.tenant_id = ${tenantId}
              AND s.cancelled_at IS NULL
              AND s.date >= ${fromDate}
              AND s.date <= ${toDate}
            GROUP BY si.product_id
          ),
          returned AS (
            SELECT
              sri.product_id,
              SUM(sri.base_qty) AS qty,
              SUM(sri.line_total) AS revenue,
              SUM(sri.base_qty::bigint * sri.unit_cost_snapshot) AS cogs
            FROM sale_return_items sri
            INNER JOIN sale_returns sr ON sr.id = sri.sale_return_id
            WHERE sri.tenant_id = ${tenantId}
              AND sr.tenant_id = ${tenantId}
              AND sr.cancelled_at IS NULL
              AND sr.date >= ${fromDate}
              AND sr.date <= ${toDate}
            GROUP BY sri.product_id
          )
        SELECT
          p.id AS product_id,
          p.name AS product_name,
          p.minor_unit_label,
          (sold.qty - COALESCE(returned.qty, 0))::bigint::text AS sold_base_qty,
          (sold.revenue - COALESCE(returned.revenue, 0))::bigint::text AS revenue,
          (sold.cogs - COALESCE(returned.cogs, 0))::bigint::text AS cogs
        FROM sold
        INNER JOIN products p ON p.id = sold.product_id AND p.tenant_id = ${tenantId}
        LEFT JOIN returned ON returned.product_id = sold.product_id
        WHERE (sold.qty - COALESCE(returned.qty, 0)) > 0
        ORDER BY (sold.revenue - COALESCE(returned.revenue, 0)) DESC
        LIMIT 10
      `);

      const topProducts: TopProductReportRow[] = topProductsRes.rows.map(
        (row) => {
          const revenue = parsePgBigInt(row.revenue);
          const cogs = parsePgBigInt(row.cogs);
          return {
            productId: row.product_id,
            productName: row.product_name,
            minorUnitLabel: row.minor_unit_label,
            soldBaseQty: parsePgBigInt(row.sold_base_qty),
            revenue,
            grossProfit: canViewProfit ? revenue - cogs : null,
          };
        },
      );

      const invRes = await tx.execute<{
        active_products_count: string;
        total_stock_units: string;
        total_cost_value: string;
        total_retail_value: string;
        zero_cost_products_count: string;
        low_stock_count: string;
      }>(sql`
        SELECT
          COALESCE(COUNT(*) FILTER (WHERE p.is_active = true), 0)::bigint::text AS active_products_count,
          COALESCE(SUM(p.stock_qty), 0)::bigint::text AS total_stock_units,
          COALESCE(SUM(p.stock_qty::bigint * p.unit_cost), 0)::bigint::text AS total_cost_value,
          COALESCE(SUM(p.stock_qty::bigint * p.minor_sell_price), 0)::bigint::text AS total_retail_value,
          COALESCE(COUNT(*) FILTER (WHERE p.stock_qty > 0 AND p.unit_cost = 0), 0)::bigint::text AS zero_cost_products_count,
          COALESCE(COUNT(*) FILTER (WHERE p.is_active = true AND p.low_stock_threshold > 0 AND p.stock_qty <= p.low_stock_threshold), 0)::bigint::text AS low_stock_count
        FROM products p
        WHERE p.tenant_id = ${tenantId} AND (p.is_active = true OR p.stock_qty > 0)
      `);
      const inv = invRes.rows[0];

      const lowStockRes = await tx.execute<{
        product_id: string;
        product_name: string;
        minor_unit_label: string;
        stock_qty: number | string;
        low_stock_threshold: number | string;
        unit_cost: string;
      }>(sql`
        SELECT
          p.id AS product_id,
          p.name AS product_name,
          p.minor_unit_label,
          p.stock_qty,
          p.low_stock_threshold,
          p.unit_cost::text AS unit_cost
        FROM products p
        WHERE p.tenant_id = ${tenantId}
          AND p.is_active = true
          AND p.low_stock_threshold > 0
          AND p.stock_qty <= p.low_stock_threshold
        ORDER BY p.stock_qty ASC, p.name ASC
        LIMIT 50
      `);

      const lowStockProducts: LowStockReportRow[] = lowStockRes.rows.map(
        (row) => ({
          productId: row.product_id,
          productName: row.product_name,
          minorUnitLabel: row.minor_unit_label,
          stockQty: parsePgBigInt(row.stock_qty),
          lowStockThreshold: parsePgBigInt(row.low_stock_threshold),
          unitCost: canViewCost ? parsePgBigInt(row.unit_cost) : null,
        }),
      );

      const debtorsRes = await tx.execute<{
        id: string;
        name: string;
        phone: string | null;
        balance: string;
      }>(sql`
        SELECT
          c.id,
          c.name,
          c.phone,
          (
            c.opening_balance
            + COALESCE(s.credit_sales, 0)
            - COALESCE(cp.payments, 0)
            - COALESCE(sr.return_credits, 0)
          )::bigint::text AS balance
        FROM customers c
        LEFT JOIN (
          SELECT customer_id, SUM(remaining_amount) AS credit_sales
          FROM sales
          WHERE tenant_id = ${tenantId} AND customer_id IS NOT NULL AND cancelled_at IS NULL
          GROUP BY customer_id
        ) s ON s.customer_id = c.id
        LEFT JOIN (
          SELECT customer_id, SUM(amount) AS payments
          FROM customer_payments
          WHERE tenant_id = ${tenantId} AND cancelled_at IS NULL
          GROUP BY customer_id
        ) cp ON cp.customer_id = c.id
        LEFT JOIN (
          SELECT customer_id, SUM(credit_applied) AS return_credits
          FROM sale_returns
          WHERE tenant_id = ${tenantId} AND customer_id IS NOT NULL AND cancelled_at IS NULL
          GROUP BY customer_id
        ) sr ON sr.customer_id = c.id
        WHERE c.tenant_id = ${tenantId}
      `);

      const creditorsRes = await tx.execute<{
        id: string;
        name: string;
        phone: string | null;
        balance: string;
      }>(sql`
        SELECT
          s.id,
          s.name,
          s.phone,
          (
            s.opening_balance
            + COALESCE(p.credit_purchases, 0)
            - COALESCE(sp.payments, 0)
            - COALESCE(pr.return_credits, 0)
          )::bigint::text AS balance
        FROM suppliers s
        LEFT JOIN (
          SELECT supplier_id, SUM(remaining_amount) AS credit_purchases
          FROM purchases
          WHERE tenant_id = ${tenantId} AND cancelled_at IS NULL
          GROUP BY supplier_id
        ) p ON p.supplier_id = s.id
        LEFT JOIN (
          SELECT supplier_id, SUM(amount) AS payments
          FROM supplier_payments
          WHERE tenant_id = ${tenantId} AND cancelled_at IS NULL
          GROUP BY supplier_id
        ) sp ON sp.supplier_id = s.id
        LEFT JOIN (
          SELECT supplier_id, SUM(credit_applied) AS return_credits
          FROM purchase_returns
          WHERE tenant_id = ${tenantId} AND cancelled_at IS NULL
          GROUP BY supplier_id
        ) pr ON pr.supplier_id = s.id
        WHERE s.tenant_id = ${tenantId}
      `);

      const mapParties = (
        rows: Array<{
          id: string;
          name: string;
          phone: string | null;
          balance: string;
        }>,
      ): { total: number; countWithBalance: number; top5: PartyBalanceRank[] } => {
        let total = 0;
        const withBal: PartyBalanceRank[] = [];
        for (const r of rows) {
          const bal = parsePgBigInt(r.balance);
          total += bal;
          if (bal > 0) {
            withBal.push({
              id: r.id,
              name: r.name,
              phone: r.phone,
              currentBalance: bal,
            });
          }
        }
        withBal.sort((a, b) => b.currentBalance - a.currentBalance);
        return {
          total,
          countWithBalance: withBal.length,
          top5: withBal.slice(0, 5),
        };
      };

      const debtors = mapParties(debtorsRes.rows);
      const creditors = mapParties(creditorsRes.rows);

      const safeBalances = await this.balanceService.computeSafeBalances(
        tx,
        tenantId,
      );
      const derivedStockMap = await this.balanceService.computeDerivedStockMap(
        tx,
        tenantId,
      );
      const inventoryMismatches = [];
      for (const [productId, entry] of derivedStockMap.entries()) {
        if (entry.storedStockQty !== entry.derivedStockQty) {
          inventoryMismatches.push({
            productId,
            productName: entry.productName,
            storedStockQty: entry.storedStockQty,
            derivedStockQty: entry.derivedStockQty,
          });
        }
      }
      const profit = canViewProfit
        ? await this.balanceService.computeProfitSummary(tx, tenantId, {
            fromDate,
            toDate,
          })
        : null;

      return {
        period: { fromDate, toDate },
        salesSummary: {
          invoicesCount: parsePgBigInt(ss?.invoices_count),
          grossSalesTotal: parsePgBigInt(ss?.gross_sales_total),
          discountsTotal: parsePgBigInt(ss?.discounts_total),
          taxTotal: parsePgBigInt(ss?.tax_total),
          returnsCount: parsePgBigInt(ss?.returns_count),
          returnsTotal: parsePgBigInt(ss?.returns_total),
          netCollectedTotal:
            parsePgBigInt(ss?.collected_sales) -
            parsePgBigInt(ss?.refunded_returns),
          creditIssuedTotal: parsePgBigInt(ss?.credit_issued),
        },
        topProducts,
        inventoryValuation: {
          activeProductsCount: parsePgBigInt(inv?.active_products_count),
          totalStockUnits: parsePgBigInt(inv?.total_stock_units),
          totalCostValue: canViewCost
            ? parsePgBigInt(inv?.total_cost_value)
            : null,
          totalRetailValue: parsePgBigInt(inv?.total_retail_value),
          zeroCostProductsCount: parsePgBigInt(inv?.zero_cost_products_count),
          lowStockCount: parsePgBigInt(inv?.low_stock_count),
          lowStockProducts,
        },
        partiesSummary: {
          totalCustomerReceivables: debtors.total,
          customersWithBalanceCount: debtors.countWithBalance,
          topDebtors: debtors.top5,
          totalSupplierPayables: creditors.total,
          suppliersWithBalanceCount: creditors.countWithBalance,
          topCreditors: creditors.top5,
        },
        reconciliation: {
          safeBalances,
          totalCustomerReceivables: debtors.total,
          totalSupplierPayables: creditors.total,
          inventoryMismatches,
          period: { fromDate, toDate },
          profit,
        },
      };
    });
  }
}
