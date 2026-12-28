import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type InventoryMismatch,
  isFutureDate,
  isValidDateInput,
  type ReconciliationSummaryResponse,
  type SafeBalances,
  type SafeType,
} from '@shelf-sync/shared';
import { eq, sql } from 'drizzle-orm';
import type { TenantTransaction } from '../database/database.service';
import { acquireAdvisoryLock, parsePgBigInt } from '../database/pg-helpers';
import { type TenantSettings, tenantSettings } from '../database/schema';

export function safeLabelAr(safeType: SafeType): string {
  switch (safeType) {
    case 'cash':
      return 'خزنة الكاش';
    case 'wallet':
      return 'المحافظ الإلكترونية';
    case 'card':
      return 'خزنة البطاقات';
  }
}

export interface ReconciliationDateFilters {
  fromDate?: string;
  toDate?: string;
}

export interface DerivedStockEntry {
  productName: string;
  storedStockQty: number;
  derivedStockQty: number;
}

@Injectable()
export class BalanceService {
  // Canonical lock acquisition order to prevent deadlocks:
  // lockSafes -> lockCustomer/lockSupplier -> lockSale/lockPurchase
  async lockSafes(tx: TenantTransaction, tenantId: string): Promise<void> {
    await acquireAdvisoryLock(tx, `safes:${tenantId}`);
  }

  async lockCustomer(
    tx: TenantTransaction,
    tenantId: string,
    customerId: string,
  ): Promise<void> {
    await acquireAdvisoryLock(tx, `customer:${tenantId}:${customerId}`);
  }

  async lockSupplier(
    tx: TenantTransaction,
    tenantId: string,
    supplierId: string,
  ): Promise<void> {
    await acquireAdvisoryLock(tx, `supplier:${tenantId}:${supplierId}`);
  }

  async lockSale(
    tx: TenantTransaction,
    tenantId: string,
    saleId: string,
  ): Promise<void> {
    await acquireAdvisoryLock(tx, `sale:${tenantId}:${saleId}`);
  }

  async lockPurchase(
    tx: TenantTransaction,
    tenantId: string,
    purchaseId: string,
  ): Promise<void> {
    await acquireAdvisoryLock(tx, `purchase:${tenantId}:${purchaseId}`);
  }

  async lockOpeningStock(
    tx: TenantTransaction,
    tenantId: string,
  ): Promise<void> {
    await acquireAdvisoryLock(tx, `opening-stock:${tenantId}`);
  }

  async getTenantSettingsOrThrow(
    tx: TenantTransaction,
    tenantId: string,
  ): Promise<TenantSettings> {
    const [settings] = await tx
      .select()
      .from(tenantSettings)
      .where(eq(tenantSettings.tenantId, tenantId))
      .limit(1);

    if (!settings) {
      throw new NotFoundException('إعدادات المتجر غير موجودة');
    }

    return settings;
  }

  assertDateNotFuture(dateStr: string, timezone: string): void {
    if (!isValidDateInput(dateStr)) {
      throw new BadRequestException('صيغة التاريخ غير صالحة');
    }
    if (isFutureDate(dateStr, timezone)) {
      throw new BadRequestException('لا يمكن تسجيل عملية بتاريخ مستقبلي');
    }
  }

  assertSafeEnabled(safeType: SafeType, settings: TenantSettings): void {
    if (safeType === 'card' && !settings.cardSafeEnabled) {
      throw new BadRequestException(
        'خزنة البطاقات غير مفعّلة في إعدادات المتجر',
      );
    }
  }

  async computeSafeBalances(
    tx: TenantTransaction,
    tenantId: string,
  ): Promise<SafeBalances> {
    const result = await tx.execute<{
      cash: string;
      wallet: string;
      card: string;
    }>(sql`
      SELECT
        (
          ts.opening_cash_balance
          + COALESCE((SELECT SUM(s.paid_cash) FROM sales s WHERE s.tenant_id = ${tenantId} AND s.cancelled_at IS NULL), 0)
          + COALESCE((SELECT SUM(cp.amount) FROM customer_payments cp WHERE cp.tenant_id = ${tenantId} AND cp.cancelled_at IS NULL AND cp.safe_type = 'cash'), 0)
          + COALESCE((SELECT SUM(CASE WHEN ot.type = 'deposit' THEN ot.amount ELSE -ot.amount END) FROM owner_transactions ot WHERE ot.tenant_id = ${tenantId} AND ot.cancelled_at IS NULL AND ot.safe_type = 'cash'), 0)
          + COALESCE((SELECT SUM(pr.cash_refund) FROM purchase_returns pr WHERE pr.tenant_id = ${tenantId} AND pr.cancelled_at IS NULL AND pr.cash_refund > 0 AND pr.refund_safe_type = 'cash'), 0)
          + COALESCE((SELECT SUM(st.amount) FROM safe_transfers st WHERE st.tenant_id = ${tenantId} AND st.cancelled_at IS NULL AND st.to_safe_type = 'cash'), 0)
          - COALESCE((SELECT SUM(p.paid_cash) FROM purchases p WHERE p.tenant_id = ${tenantId} AND p.cancelled_at IS NULL), 0)
          - COALESCE((SELECT SUM(sp.amount) FROM supplier_payments sp WHERE sp.tenant_id = ${tenantId} AND sp.cancelled_at IS NULL AND sp.safe_type = 'cash'), 0)
          - COALESCE((SELECT SUM(e.amount) FROM expenses e WHERE e.tenant_id = ${tenantId} AND e.cancelled_at IS NULL AND e.safe_type = 'cash'), 0)
          - COALESCE((SELECT SUM(sr.cash_refund) FROM sale_returns sr WHERE sr.tenant_id = ${tenantId} AND sr.cancelled_at IS NULL AND sr.cash_refund > 0 AND sr.refund_safe_type = 'cash'), 0)
          - COALESCE((SELECT SUM(st.amount) FROM safe_transfers st WHERE st.tenant_id = ${tenantId} AND st.cancelled_at IS NULL AND st.from_safe_type = 'cash'), 0)
        )::bigint::text AS cash,
        (
          ts.opening_wallet_balance
          + COALESCE((SELECT SUM(s.paid_wallet) FROM sales s WHERE s.tenant_id = ${tenantId} AND s.cancelled_at IS NULL), 0)
          + COALESCE((SELECT SUM(cp.amount) FROM customer_payments cp WHERE cp.tenant_id = ${tenantId} AND cp.cancelled_at IS NULL AND cp.safe_type = 'wallet'), 0)
          + COALESCE((SELECT SUM(CASE WHEN ot.type = 'deposit' THEN ot.amount ELSE -ot.amount END) FROM owner_transactions ot WHERE ot.tenant_id = ${tenantId} AND ot.cancelled_at IS NULL AND ot.safe_type = 'wallet'), 0)
          + COALESCE((SELECT SUM(pr.cash_refund) FROM purchase_returns pr WHERE pr.tenant_id = ${tenantId} AND pr.cancelled_at IS NULL AND pr.cash_refund > 0 AND pr.refund_safe_type = 'wallet'), 0)
          + COALESCE((SELECT SUM(st.amount) FROM safe_transfers st WHERE st.tenant_id = ${tenantId} AND st.cancelled_at IS NULL AND st.to_safe_type = 'wallet'), 0)
          - COALESCE((SELECT SUM(p.paid_wallet) FROM purchases p WHERE p.tenant_id = ${tenantId} AND p.cancelled_at IS NULL), 0)
          - COALESCE((SELECT SUM(sp.amount) FROM supplier_payments sp WHERE sp.tenant_id = ${tenantId} AND sp.cancelled_at IS NULL AND sp.safe_type = 'wallet'), 0)
          - COALESCE((SELECT SUM(e.amount) FROM expenses e WHERE e.tenant_id = ${tenantId} AND e.cancelled_at IS NULL AND e.safe_type = 'wallet'), 0)
          - COALESCE((SELECT SUM(sr.cash_refund) FROM sale_returns sr WHERE sr.tenant_id = ${tenantId} AND sr.cancelled_at IS NULL AND sr.cash_refund > 0 AND sr.refund_safe_type = 'wallet'), 0)
          - COALESCE((SELECT SUM(st.amount) FROM safe_transfers st WHERE st.tenant_id = ${tenantId} AND st.cancelled_at IS NULL AND st.from_safe_type = 'wallet'), 0)
        )::bigint::text AS wallet,
        (
          ts.opening_card_balance
          + COALESCE((SELECT SUM(s.paid_card) FROM sales s WHERE s.tenant_id = ${tenantId} AND s.cancelled_at IS NULL), 0)
          + COALESCE((SELECT SUM(cp.amount) FROM customer_payments cp WHERE cp.tenant_id = ${tenantId} AND cp.cancelled_at IS NULL AND cp.safe_type = 'card'), 0)
          + COALESCE((SELECT SUM(CASE WHEN ot.type = 'deposit' THEN ot.amount ELSE -ot.amount END) FROM owner_transactions ot WHERE ot.tenant_id = ${tenantId} AND ot.cancelled_at IS NULL AND ot.safe_type = 'card'), 0)
          + COALESCE((SELECT SUM(pr.cash_refund) FROM purchase_returns pr WHERE pr.tenant_id = ${tenantId} AND pr.cancelled_at IS NULL AND pr.cash_refund > 0 AND pr.refund_safe_type = 'card'), 0)
          + COALESCE((SELECT SUM(st.amount) FROM safe_transfers st WHERE st.tenant_id = ${tenantId} AND st.cancelled_at IS NULL AND st.to_safe_type = 'card'), 0)
          - COALESCE((SELECT SUM(p.paid_card) FROM purchases p WHERE p.tenant_id = ${tenantId} AND p.cancelled_at IS NULL), 0)
          - COALESCE((SELECT SUM(sp.amount) FROM supplier_payments sp WHERE sp.tenant_id = ${tenantId} AND sp.cancelled_at IS NULL AND sp.safe_type = 'card'), 0)
          - COALESCE((SELECT SUM(e.amount) FROM expenses e WHERE e.tenant_id = ${tenantId} AND e.cancelled_at IS NULL AND e.safe_type = 'card'), 0)
          - COALESCE((SELECT SUM(sr.cash_refund) FROM sale_returns sr WHERE sr.tenant_id = ${tenantId} AND sr.cancelled_at IS NULL AND sr.cash_refund > 0 AND sr.refund_safe_type = 'card'), 0)
          - COALESCE((SELECT SUM(st.amount) FROM safe_transfers st WHERE st.tenant_id = ${tenantId} AND st.cancelled_at IS NULL AND st.from_safe_type = 'card'), 0)
        )::bigint::text AS card
      FROM tenant_settings ts
      WHERE ts.tenant_id = ${tenantId}
      LIMIT 1
    `);

    const row = result.rows[0];
    if (!row) {
      throw new NotFoundException('إعدادات المتجر غير موجودة');
    }

    const cash = parsePgBigInt(row.cash);
    const wallet = parsePgBigInt(row.wallet);
    const card = parsePgBigInt(row.card);

    return {
      cash,
      wallet,
      card,
      total: cash + wallet + card,
    };
  }

  async computeCustomerBalance(
    tx: TenantTransaction,
    tenantId: string,
    customerId: string,
  ): Promise<number> {
    const result = await tx.execute<{ balance: string }>(sql`
      SELECT
        (
          c.opening_balance
          + COALESCE((SELECT SUM(s.remaining_amount) FROM sales s WHERE s.tenant_id = ${tenantId} AND s.customer_id = c.id AND s.cancelled_at IS NULL), 0)
          - COALESCE((SELECT SUM(cp.amount) FROM customer_payments cp WHERE cp.tenant_id = ${tenantId} AND cp.customer_id = c.id AND cp.cancelled_at IS NULL), 0)
          - COALESCE((SELECT SUM(sr.credit_applied) FROM sale_returns sr WHERE sr.tenant_id = ${tenantId} AND sr.customer_id = c.id AND sr.cancelled_at IS NULL), 0)
        )::bigint::text AS balance
      FROM customers c
      WHERE c.tenant_id = ${tenantId} AND c.id = ${customerId}
      LIMIT 1
    `);

    const row = result.rows[0];
    if (!row) {
      throw new NotFoundException('العميل غير موجود');
    }

    return parsePgBigInt(row.balance);
  }

  async computeCustomerBalancesMap(
    tx: TenantTransaction,
    tenantId: string,
  ): Promise<Map<string, number>> {
    const result = await tx.execute<{ id: string; balance: string }>(sql`
      SELECT
        c.id,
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

    const map = new Map<string, number>();
    for (const row of result.rows) {
      map.set(row.id, parsePgBigInt(row.balance));
    }
    return map;
  }

  async computeSupplierBalance(
    tx: TenantTransaction,
    tenantId: string,
    supplierId: string,
  ): Promise<number> {
    const result = await tx.execute<{ balance: string }>(sql`
      SELECT
        (
          s.opening_balance
          + COALESCE((SELECT SUM(p.remaining_amount) FROM purchases p WHERE p.tenant_id = ${tenantId} AND p.supplier_id = s.id AND p.cancelled_at IS NULL), 0)
          - COALESCE((SELECT SUM(sp.amount) FROM supplier_payments sp WHERE sp.tenant_id = ${tenantId} AND sp.supplier_id = s.id AND sp.cancelled_at IS NULL), 0)
          - COALESCE((SELECT SUM(pr.credit_applied) FROM purchase_returns pr WHERE pr.tenant_id = ${tenantId} AND pr.supplier_id = s.id AND pr.cancelled_at IS NULL), 0)
        )::bigint::text AS balance
      FROM suppliers s
      WHERE s.tenant_id = ${tenantId} AND s.id = ${supplierId}
      LIMIT 1
    `);

    const row = result.rows[0];
    if (!row) {
      throw new NotFoundException('المورد غير موجود');
    }

    return parsePgBigInt(row.balance);
  }

  async computeSupplierBalancesMap(
    tx: TenantTransaction,
    tenantId: string,
  ): Promise<Map<string, number>> {
    const result = await tx.execute<{ id: string; balance: string }>(sql`
      SELECT
        s.id,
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

    const map = new Map<string, number>();
    for (const row of result.rows) {
      map.set(row.id, parsePgBigInt(row.balance));
    }
    return map;
  }

  async computeDerivedStockMap(
    tx: TenantTransaction,
    tenantId: string,
  ): Promise<Map<string, DerivedStockEntry>> {
    const result = await tx.execute<{
      id: string;
      name: string;
      stock_qty: number | string;
      derived_stock_qty: string;
    }>(sql`
      SELECT
        p.id,
        p.name,
        p.stock_qty,
        (
          p.opening_stock_qty
          + COALESCE(pi.purchased_qty, 0)
          + COALESCE(sri.sale_returned_qty, 0)
          - COALESCE(si.sold_qty, 0)
          - COALESCE(pri.purchase_returned_qty, 0)
        )::bigint::text AS derived_stock_qty
      FROM products p
      LEFT JOIN (
        SELECT item.product_id, SUM(item.base_qty) AS purchased_qty
        FROM purchase_items item
        INNER JOIN purchases hdr ON hdr.id = item.purchase_id
        WHERE item.tenant_id = ${tenantId} AND hdr.tenant_id = ${tenantId} AND hdr.cancelled_at IS NULL
        GROUP BY item.product_id
      ) pi ON pi.product_id = p.id
      LEFT JOIN (
        SELECT item.product_id, SUM(item.base_qty) AS sale_returned_qty
        FROM sale_return_items item
        INNER JOIN sale_returns hdr ON hdr.id = item.sale_return_id
        WHERE item.tenant_id = ${tenantId} AND hdr.tenant_id = ${tenantId} AND hdr.cancelled_at IS NULL
        GROUP BY item.product_id
      ) sri ON sri.product_id = p.id
      LEFT JOIN (
        SELECT item.product_id, SUM(item.base_qty) AS sold_qty
        FROM sale_items item
        INNER JOIN sales hdr ON hdr.id = item.sale_id
        WHERE item.tenant_id = ${tenantId} AND hdr.tenant_id = ${tenantId} AND hdr.cancelled_at IS NULL
        GROUP BY item.product_id
      ) si ON si.product_id = p.id
      LEFT JOIN (
        SELECT item.product_id, SUM(item.base_qty) AS purchase_returned_qty
        FROM purchase_return_items item
        INNER JOIN purchase_returns hdr ON hdr.id = item.purchase_return_id
        WHERE item.tenant_id = ${tenantId} AND hdr.tenant_id = ${tenantId} AND hdr.cancelled_at IS NULL
        GROUP BY item.product_id
      ) pri ON pri.product_id = p.id
      WHERE p.tenant_id = ${tenantId}
    `);

    const map = new Map<string, DerivedStockEntry>();
    for (const row of result.rows) {
      map.set(row.id, {
        productName: row.name,
        storedStockQty: parsePgBigInt(row.stock_qty),
        derivedStockQty: parsePgBigInt(row.derived_stock_qty),
      });
    }
    return map;
  }

  async computeReconciliationSummary(
    tx: TenantTransaction,
    tenantId: string,
    filters: ReconciliationDateFilters = {},
  ): Promise<ReconciliationSummaryResponse> {
    const fromDate = filters.fromDate?.trim() || undefined;
    const toDate = filters.toDate?.trim() || undefined;

    if (fromDate && !isValidDateInput(fromDate)) {
      throw new BadRequestException('تاريخ البداية غير صالح');
    }
    if (toDate && !isValidDateInput(toDate)) {
      throw new BadRequestException('تاريخ النهاية غير صالح');
    }
    if (fromDate && toDate && fromDate > toDate) {
      throw new BadRequestException(
        'تاريخ البداية لا يمكن أن يكون بعد تاريخ النهاية',
      );
    }

    const safeBalances = await this.computeSafeBalances(tx, tenantId);
    const customerBalancesMap = await this.computeCustomerBalancesMap(
      tx,
      tenantId,
    );
    const supplierBalancesMap = await this.computeSupplierBalancesMap(
      tx,
      tenantId,
    );
    const derivedStockMap = await this.computeDerivedStockMap(tx, tenantId);

    const salesDateFilter = sql`
      ${fromDate ? sql`AND s.date >= ${fromDate}` : sql``}
      ${toDate ? sql`AND s.date <= ${toDate}` : sql``}
    `;
    const saleReturnsDateFilter = sql`
      ${fromDate ? sql`AND sr.date >= ${fromDate}` : sql``}
      ${toDate ? sql`AND sr.date <= ${toDate}` : sql``}
    `;
    const expensesDateFilter = sql`
      ${fromDate ? sql`AND e.date >= ${fromDate}` : sql``}
      ${toDate ? sql`AND e.date <= ${toDate}` : sql``}
    `;

    const profitResult = await tx.execute<{
      sales_net_revenue: string;
      sales_tax: string;
      returns_net_subtotal: string;
      returns_tax: string;
      sales_cogs: string;
      returns_cogs: string;
      operating_expenses: string;
    }>(sql`
      SELECT
        COALESCE((SELECT SUM(s.subtotal - s.discount_amount) FROM sales s WHERE s.tenant_id = ${tenantId} AND s.cancelled_at IS NULL ${salesDateFilter}), 0)::bigint::text AS sales_net_revenue,
        COALESCE((SELECT SUM(s.tax_amount) FROM sales s WHERE s.tenant_id = ${tenantId} AND s.cancelled_at IS NULL ${salesDateFilter}), 0)::bigint::text AS sales_tax,
        COALESCE((SELECT SUM(sr.net_subtotal) FROM sale_returns sr WHERE sr.tenant_id = ${tenantId} AND sr.cancelled_at IS NULL ${saleReturnsDateFilter}), 0)::bigint::text AS returns_net_subtotal,
        COALESCE((SELECT SUM(sr.tax_share) FROM sale_returns sr WHERE sr.tenant_id = ${tenantId} AND sr.cancelled_at IS NULL ${saleReturnsDateFilter}), 0)::bigint::text AS returns_tax,
        COALESCE((
          SELECT SUM(si.base_qty::bigint * si.unit_cost_snapshot)
          FROM sale_items si
          INNER JOIN sales s ON s.id = si.sale_id
          WHERE si.tenant_id = ${tenantId} AND s.tenant_id = ${tenantId} AND s.cancelled_at IS NULL ${salesDateFilter}
        ), 0)::bigint::text AS sales_cogs,
        COALESCE((
          SELECT SUM(sri.base_qty::bigint * sri.unit_cost_snapshot)
          FROM sale_return_items sri
          INNER JOIN sale_returns sr ON sr.id = sri.sale_return_id
          WHERE sri.tenant_id = ${tenantId} AND sr.tenant_id = ${tenantId} AND sr.cancelled_at IS NULL ${saleReturnsDateFilter}
        ), 0)::bigint::text AS returns_cogs,
        COALESCE((SELECT SUM(e.amount) FROM expenses e WHERE e.tenant_id = ${tenantId} AND e.cancelled_at IS NULL ${expensesDateFilter}), 0)::bigint::text AS operating_expenses
    `);

    let totalCustomerReceivables = 0;
    for (const bal of customerBalancesMap.values()) {
      totalCustomerReceivables += bal;
    }

    let totalSupplierPayables = 0;
    for (const bal of supplierBalancesMap.values()) {
      totalSupplierPayables += bal;
    }

    const inventoryMismatches: InventoryMismatch[] = [];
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

    const row = profitResult.rows[0];
    const netSalesRevenue =
      parsePgBigInt(row?.sales_net_revenue) -
      parsePgBigInt(row?.returns_net_subtotal);
    const taxCollected =
      parsePgBigInt(row?.sales_tax) - parsePgBigInt(row?.returns_tax);
    const cogs =
      parsePgBigInt(row?.sales_cogs) - parsePgBigInt(row?.returns_cogs);
    const grossProfit = netSalesRevenue - cogs;
    const operatingExpenses = parsePgBigInt(row?.operating_expenses);
    const netProfit = grossProfit - operatingExpenses;

    return {
      safeBalances,
      totalCustomerReceivables,
      totalSupplierPayables,
      inventoryMismatches,
      period: {
        fromDate: fromDate ?? null,
        toDate: toDate ?? null,
      },
      profit: {
        netSalesRevenue,
        taxCollected,
        cogs,
        grossProfit,
        operatingExpenses,
        netProfit,
      },
    };
  }
}
