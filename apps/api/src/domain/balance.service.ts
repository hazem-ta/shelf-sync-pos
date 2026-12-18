import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  isFutureDate,
  isValidDateInput,
  type SafeBalances,
  type SafeType,
} from '@shelf-sync/shared';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { TenantTransaction } from '../database/database.service';
import { acquireAdvisoryLock, parsePgBigInt } from '../database/pg-helpers';
import {
  customerPayments,
  customers,
  expenses,
  ownerTransactions,
  safeTransfers,
  supplierPayments,
  suppliers,
  type TenantSettings,
  tenantSettings,
} from '../database/schema';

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

@Injectable()
export class BalanceService {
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
    const settings = await this.getTenantSettingsOrThrow(tx, tenantId);

    const balances: Record<SafeType, number> = {
      cash: parsePgBigInt(settings.openingCashBalance),
      wallet: parsePgBigInt(settings.openingWalletBalance),
      card: parsePgBigInt(settings.openingCardBalance),
    };

    const customerPaymentRows = await tx
      .select({
        safeType: customerPayments.safeType,
        total: sql<string>`COALESCE(SUM(${customerPayments.amount}), 0)`,
      })
      .from(customerPayments)
      .where(
        and(
          eq(customerPayments.tenantId, tenantId),
          isNull(customerPayments.cancelledAt),
        ),
      )
      .groupBy(customerPayments.safeType);

    const supplierPaymentRows = await tx
      .select({
        safeType: supplierPayments.safeType,
        total: sql<string>`COALESCE(SUM(${supplierPayments.amount}), 0)`,
      })
      .from(supplierPayments)
      .where(
        and(
          eq(supplierPayments.tenantId, tenantId),
          isNull(supplierPayments.cancelledAt),
        ),
      )
      .groupBy(supplierPayments.safeType);

    const expenseRows = await tx
      .select({
        safeType: expenses.safeType,
        total: sql<string>`COALESCE(SUM(${expenses.amount}), 0)`,
      })
      .from(expenses)
      .where(
        and(eq(expenses.tenantId, tenantId), isNull(expenses.cancelledAt)),
      )
      .groupBy(expenses.safeType);

    const ownerRows = await tx
      .select({
        type: ownerTransactions.type,
        safeType: ownerTransactions.safeType,
        total: sql<string>`COALESCE(SUM(${ownerTransactions.amount}), 0)`,
      })
      .from(ownerTransactions)
      .where(
        and(
          eq(ownerTransactions.tenantId, tenantId),
          isNull(ownerTransactions.cancelledAt),
        ),
      )
      .groupBy(ownerTransactions.type, ownerTransactions.safeType);

    const transferOutRows = await tx
      .select({
        safeType: safeTransfers.fromSafeType,
        total: sql<string>`COALESCE(SUM(${safeTransfers.amount}), 0)`,
      })
      .from(safeTransfers)
      .where(
        and(
          eq(safeTransfers.tenantId, tenantId),
          isNull(safeTransfers.cancelledAt),
        ),
      )
      .groupBy(safeTransfers.fromSafeType);

    const transferInRows = await tx
      .select({
        safeType: safeTransfers.toSafeType,
        total: sql<string>`COALESCE(SUM(${safeTransfers.amount}), 0)`,
      })
      .from(safeTransfers)
      .where(
        and(
          eq(safeTransfers.tenantId, tenantId),
          isNull(safeTransfers.cancelledAt),
        ),
      )
      .groupBy(safeTransfers.toSafeType);

    for (const row of customerPaymentRows) {
      const safe = row.safeType as SafeType;
      balances[safe] += parsePgBigInt(row.total);
    }

    for (const row of supplierPaymentRows) {
      const safe = row.safeType as SafeType;
      balances[safe] -= parsePgBigInt(row.total);
    }

    for (const row of expenseRows) {
      const safe = row.safeType as SafeType;
      balances[safe] -= parsePgBigInt(row.total);
    }

    for (const row of ownerRows) {
      const safe = row.safeType as SafeType;
      const amount = parsePgBigInt(row.total);
      if (row.type === 'deposit') {
        balances[safe] += amount;
      } else {
        balances[safe] -= amount;
      }
    }

    for (const row of transferOutRows) {
      const safe = row.safeType as SafeType;
      balances[safe] -= parsePgBigInt(row.total);
    }

    for (const row of transferInRows) {
      const safe = row.safeType as SafeType;
      balances[safe] += parsePgBigInt(row.total);
    }

    return {
      cash: balances.cash,
      wallet: balances.wallet,
      card: balances.card,
      total: balances.cash + balances.wallet + balances.card,
    };
  }

  async computeCustomerBalance(
    tx: TenantTransaction,
    tenantId: string,
    customerId: string,
  ): Promise<number> {
    const [customer] = await tx
      .select({ openingBalance: customers.openingBalance })
      .from(customers)
      .where(
        and(eq(customers.tenantId, tenantId), eq(customers.id, customerId)),
      )
      .limit(1);

    if (!customer) {
      throw new NotFoundException('العميل غير موجود');
    }

    const [paidRow] = await tx
      .select({
        total: sql<string>`COALESCE(SUM(${customerPayments.amount}), 0)`,
      })
      .from(customerPayments)
      .where(
        and(
          eq(customerPayments.tenantId, tenantId),
          eq(customerPayments.customerId, customerId),
          isNull(customerPayments.cancelledAt),
        ),
      );

    return (
      parsePgBigInt(customer.openingBalance) - parsePgBigInt(paidRow?.total)
    );
  }

  async computeCustomerBalancesMap(
    tx: TenantTransaction,
    tenantId: string,
  ): Promise<Map<string, number>> {
    const customerRows = await tx
      .select({
        id: customers.id,
        openingBalance: customers.openingBalance,
      })
      .from(customers)
      .where(eq(customers.tenantId, tenantId));

    const paymentRows = await tx
      .select({
        customerId: customerPayments.customerId,
        total: sql<string>`COALESCE(SUM(${customerPayments.amount}), 0)`,
      })
      .from(customerPayments)
      .where(
        and(
          eq(customerPayments.tenantId, tenantId),
          isNull(customerPayments.cancelledAt),
        ),
      )
      .groupBy(customerPayments.customerId);

    const paidMap = new Map<string, number>();
    for (const row of paymentRows) {
      paidMap.set(row.customerId, parsePgBigInt(row.total));
    }

    const result = new Map<string, number>();
    for (const c of customerRows) {
      result.set(
        c.id,
        parsePgBigInt(c.openingBalance) - (paidMap.get(c.id) ?? 0),
      );
    }
    return result;
  }

  async computeSupplierBalance(
    tx: TenantTransaction,
    tenantId: string,
    supplierId: string,
  ): Promise<number> {
    const [supplier] = await tx
      .select({ openingBalance: suppliers.openingBalance })
      .from(suppliers)
      .where(
        and(eq(suppliers.tenantId, tenantId), eq(suppliers.id, supplierId)),
      )
      .limit(1);

    if (!supplier) {
      throw new NotFoundException('المورد غير موجود');
    }

    const [paidRow] = await tx
      .select({
        total: sql<string>`COALESCE(SUM(${supplierPayments.amount}), 0)`,
      })
      .from(supplierPayments)
      .where(
        and(
          eq(supplierPayments.tenantId, tenantId),
          eq(supplierPayments.supplierId, supplierId),
          isNull(supplierPayments.cancelledAt),
        ),
      );

    return (
      parsePgBigInt(supplier.openingBalance) - parsePgBigInt(paidRow?.total)
    );
  }

  async computeSupplierBalancesMap(
    tx: TenantTransaction,
    tenantId: string,
  ): Promise<Map<string, number>> {
    const supplierRows = await tx
      .select({
        id: suppliers.id,
        openingBalance: suppliers.openingBalance,
      })
      .from(suppliers)
      .where(eq(suppliers.tenantId, tenantId));

    const paymentRows = await tx
      .select({
        supplierId: supplierPayments.supplierId,
        total: sql<string>`COALESCE(SUM(${supplierPayments.amount}), 0)`,
      })
      .from(supplierPayments)
      .where(
        and(
          eq(supplierPayments.tenantId, tenantId),
          isNull(supplierPayments.cancelledAt),
        ),
      )
      .groupBy(supplierPayments.supplierId);

    const paidMap = new Map<string, number>();
    for (const row of paymentRows) {
      paidMap.set(row.supplierId, parsePgBigInt(row.total));
    }

    const result = new Map<string, number>();
    for (const s of supplierRows) {
      result.set(
        s.id,
        parsePgBigInt(s.openingBalance) - (paidMap.get(s.id) ?? 0),
      );
    }
    return result;
  }
}
