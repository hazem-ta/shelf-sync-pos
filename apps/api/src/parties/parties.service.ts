import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type CancelRecordInput,
  cancelRecordSchema,
  type CreatePartyInput,
  type CreatePartyPaymentInput,
  createPartyPaymentSchema,
  createPartySchema,
  formatMoney,
  normalizeName,
  normalizePhone,
  type PartyResponse,
  type PartyStatementEntry,
  type PartyStatementResponse,
  type SafeType,
  todayInputInTz,
  type UpdatePartyInput,
  updatePartySchema,
} from '@shelf-sync/shared';
import { and, asc, eq } from 'drizzle-orm';
import type { AuthContext } from '../auth/auth.types';
import { DatabaseService } from '../database/database.service';
import { parsePgBigInt } from '../database/pg-helpers';
import {
  type CustomerPaymentRow,
  type CustomerRow,
  customerPayments,
  customers,
  type PurchaseReturnRow,
  type PurchaseRow,
  purchaseReturns,
  purchases,
  type SaleReturnRow,
  type SaleRow,
  saleReturns,
  sales,
  type SupplierPaymentRow,
  type SupplierRow,
  supplierPayments,
  suppliers,
} from '../database/schema';
import { BalanceService, safeLabelAr } from '../domain/balance.service';
import { IdempotencyService } from '../domain/idempotency.service';

export interface PartyListFilters {
  search?: string;
  hasBalanceOnly?: boolean;
  includeInactive?: boolean;
}

export interface PartyPaymentResponse {
  id: string;
  partyId: string;
  safeType: SafeType;
  amount: number;
  date: string;
  notes: string;
  createdByUserId: string;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdAt: string;
}

export interface PartyPaymentMutationResponse {
  payment: PartyPaymentResponse;
  currentBalance: number;
}

function normalizeNullablePhone(
  phone: string | null | undefined,
): string | null {
  if (!phone) {
    return null;
  }
  const normalized = normalizePhone(phone);
  return normalized.length > 0 ? normalized : null;
}

function formatPartyRow(
  row: CustomerRow | SupplierRow,
  currentBalance: number,
): PartyResponse {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone ?? null,
    address: row.address,
    openingBalance: parsePgBigInt(row.openingBalance),
    currentBalance,
    notes: row.notes,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function formatCustomerPaymentRow(
  row: CustomerPaymentRow,
): PartyPaymentResponse {
  return {
    id: row.id,
    partyId: row.customerId,
    safeType: row.safeType as SafeType,
    amount: parsePgBigInt(row.amount),
    date: row.date,
    notes: row.notes,
    createdByUserId: row.createdByUserId,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    cancelReason: row.cancelReason ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function formatSupplierPaymentRow(
  row: SupplierPaymentRow,
): PartyPaymentResponse {
  return {
    id: row.id,
    partyId: row.supplierId,
    safeType: row.safeType as SafeType,
    amount: parsePgBigInt(row.amount),
    date: row.date,
    notes: row.notes,
    createdByUserId: row.createdByUserId,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    cancelReason: row.cancelReason ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function extractPgErrorInfo(err: unknown): {
  code?: string;
  constraint?: string;
  detail?: string;
} {
  if (!err || typeof err !== 'object') {
    return {};
  }
  const obj = err as Record<string, unknown>;
  const cause =
    obj.cause && typeof obj.cause === 'object'
      ? (obj.cause as Record<string, unknown>)
      : undefined;

  return {
    code:
      typeof obj.code === 'string'
        ? obj.code
        : typeof cause?.code === 'string'
          ? cause.code
          : undefined,
    constraint:
      typeof obj.constraint === 'string'
        ? obj.constraint
        : typeof cause?.constraint === 'string'
          ? cause.constraint
          : undefined,
    detail:
      typeof obj.detail === 'string'
        ? obj.detail
        : typeof cause?.detail === 'string'
          ? cause.detail
          : undefined,
  };
}

function rethrowPartyUniqueConflict(err: unknown): never {
  const { code, constraint, detail } = extractPgErrorInfo(err);
  if (code === '23505') {
    const marker = `${constraint ?? ''} ${detail ?? ''}`.toLowerCase();
    if (marker.includes('phone')) {
      throw new ConflictException('رقم الهاتف مسجل بالفعل');
    }
    if (marker.includes('normalized_name') || marker.includes('name')) {
      throw new ConflictException('الاسم مسجل بالفعل');
    }
    throw new ConflictException('الاسم مسجل بالفعل');
  }
  throw err;
}

function matchesSearchFilter(
  row: CustomerRow | SupplierRow,
  search: string | undefined,
): boolean {
  const trimmed = search?.trim();
  if (!trimmed) {
    return true;
  }
  const normalizedQuery = normalizeName(trimmed);
  if (normalizedQuery && row.normalizedName.includes(normalizedQuery)) {
    return true;
  }
  if (row.phone) {
    const phoneQuery = normalizePhone(trimmed);
    if (
      row.phone.includes(trimmed) ||
      (phoneQuery.length > 0 && row.phone.includes(phoneQuery))
    ) {
      return true;
    }
  }
  return false;
}

interface StatementEvent {
  id: string;
  type: PartyStatementEntry['type'];
  date: string;
  createdAt: Date;
  description: string;
  safeType: SafeType | null;
  debit: number;
  credit: number;
  cancelledAt: Date | null;
  cancelReason: string | null;
}

function finalizeStatementEntries(
  party: CustomerRow | SupplierRow,
  events: StatementEvent[],
  timezone: string,
): { entries: PartyStatementEntry[]; finalBalance: number } {
  const entries: PartyStatementEntry[] = [];
  let runningBalance = 0;

  const opening = parsePgBigInt(party.openingBalance);
  if (opening > 0) {
    runningBalance += opening;
    entries.push({
      id: `opening-${party.id}`,
      type: 'opening_balance',
      date: todayInputInTz(timezone, party.createdAt),
      createdAt: party.createdAt.toISOString(),
      description: 'رصيد افتتاحي',
      safeType: null,
      debit: opening,
      credit: 0,
      runningBalance,
      cancelledAt: null,
      cancelReason: null,
    });
  }

  const sorted = [...events].sort((a, b) => {
    if (a.date !== b.date) {
      return a.date < b.date ? -1 : 1;
    }
    return a.createdAt.getTime() - b.createdAt.getTime();
  });

  for (const event of sorted) {
    if (event.cancelledAt === null) {
      runningBalance += event.debit - event.credit;
    }

    entries.push({
      id: event.id,
      type: event.type,
      date: event.date,
      createdAt: event.createdAt.toISOString(),
      description: event.description,
      safeType: event.safeType,
      debit: event.debit,
      credit: event.credit,
      runningBalance,
      cancelledAt: event.cancelledAt ? event.cancelledAt.toISOString() : null,
      cancelReason: event.cancelReason,
    });
  }

  return { entries, finalBalance: runningBalance };
}

function buildCustomerStatementEntries(
  customer: CustomerRow,
  payments: CustomerPaymentRow[],
  customerSales: SaleRow[],
  customerSaleReturns: SaleReturnRow[],
  timezone: string,
  currencyLabel: string,
): { entries: PartyStatementEntry[]; finalBalance: number } {
  const events: StatementEvent[] = [];

  for (const sale of customerSales) {
    const total = parsePgBigInt(sale.total);
    const paid = parsePgBigInt(sale.paidTotal);
    const baseDescription = `فاتورة بيع ${sale.invoiceNo}`;
    events.push({
      id: sale.id,
      type: 'sale',
      date: sale.date,
      createdAt: sale.createdAt,
      description: sale.notes ? `${baseDescription} - ${sale.notes}` : baseDescription,
      safeType: null,
      debit: total,
      credit: paid,
      cancelledAt: sale.cancelledAt,
      cancelReason: sale.cancelReason ?? null,
    });
  }

  for (const payment of payments) {
    const safeType = payment.safeType as SafeType;
    const baseDescription = `تحصيل دفعة (${safeLabelAr(safeType)})`;
    events.push({
      id: payment.id,
      type: 'payment',
      date: payment.date,
      createdAt: payment.createdAt,
      description: payment.notes
        ? `${baseDescription} - ${payment.notes}`
        : baseDescription,
      safeType,
      debit: 0,
      credit: parsePgBigInt(payment.amount),
      cancelledAt: payment.cancelledAt,
      cancelReason: payment.cancelReason ?? null,
    });
  }

  for (const ret of customerSaleReturns) {
    const creditApplied = parsePgBigInt(ret.creditApplied);
    const cashRefund = parsePgBigInt(ret.cashRefund);
    const refundNote =
      cashRefund > 0 && ret.refundSafeType
        ? ` (رد نقدي ${formatMoney(cashRefund, currencyLabel)} من ${safeLabelAr(ret.refundSafeType as SafeType)})`
        : '';
    const baseDescription = `مرتجع بيع ${ret.returnNo}${refundNote}`;
    events.push({
      id: ret.id,
      type: 'sale_return',
      date: ret.date,
      createdAt: ret.createdAt,
      description: ret.notes ? `${baseDescription} - ${ret.notes}` : baseDescription,
      safeType: (ret.refundSafeType as SafeType | null) ?? null,
      debit: 0,
      credit: creditApplied,
      cancelledAt: ret.cancelledAt,
      cancelReason: ret.cancelReason ?? null,
    });
  }

  return finalizeStatementEntries(customer, events, timezone);
}

function buildSupplierStatementEntries(
  supplier: SupplierRow,
  payments: SupplierPaymentRow[],
  supplierPurchases: PurchaseRow[],
  supplierPurchaseReturns: PurchaseReturnRow[],
  timezone: string,
  currencyLabel: string,
): { entries: PartyStatementEntry[]; finalBalance: number } {
  const events: StatementEvent[] = [];

  for (const purchase of supplierPurchases) {
    const total = parsePgBigInt(purchase.total);
    const paid = parsePgBigInt(purchase.paidTotal);
    const baseDescription = `فاتورة مشتريات ${purchase.purchaseNo}`;
    events.push({
      id: purchase.id,
      type: 'purchase',
      date: purchase.date,
      createdAt: purchase.createdAt,
      description: purchase.notes
        ? `${baseDescription} - ${purchase.notes}`
        : baseDescription,
      safeType: null,
      debit: total,
      credit: paid,
      cancelledAt: purchase.cancelledAt,
      cancelReason: purchase.cancelReason ?? null,
    });
  }

  for (const payment of payments) {
    const safeType = payment.safeType as SafeType;
    const baseDescription = `سداد دفعة (${safeLabelAr(safeType)})`;
    events.push({
      id: payment.id,
      type: 'payment',
      date: payment.date,
      createdAt: payment.createdAt,
      description: payment.notes
        ? `${baseDescription} - ${payment.notes}`
        : baseDescription,
      safeType,
      debit: 0,
      credit: parsePgBigInt(payment.amount),
      cancelledAt: payment.cancelledAt,
      cancelReason: payment.cancelReason ?? null,
    });
  }

  for (const ret of supplierPurchaseReturns) {
    const creditApplied = parsePgBigInt(ret.creditApplied);
    const cashRefund = parsePgBigInt(ret.cashRefund);
    const refundNote =
      cashRefund > 0 && ret.refundSafeType
        ? ` (استرداد نقدي ${formatMoney(cashRefund, currencyLabel)} إلى ${safeLabelAr(ret.refundSafeType as SafeType)})`
        : '';
    const baseDescription = `مرتجع توريد ${ret.returnNo}${refundNote}`;
    events.push({
      id: ret.id,
      type: 'purchase_return',
      date: ret.date,
      createdAt: ret.createdAt,
      description: ret.notes ? `${baseDescription} - ${ret.notes}` : baseDescription,
      safeType: (ret.refundSafeType as SafeType | null) ?? null,
      debit: 0,
      credit: creditApplied,
      cancelledAt: ret.cancelledAt,
      cancelReason: ret.cancelReason ?? null,
    });
  }

  return finalizeStatementEntries(supplier, events, timezone);
}

@Injectable()
export class PartiesService {
  constructor(
    @Inject(DatabaseService) private readonly databaseService: DatabaseService,
    @Inject(BalanceService) private readonly balanceService: BalanceService,
    @Inject(IdempotencyService)
    private readonly idempotencyService: IdempotencyService,
  ) {}

  async listCustomers(
    tenantId: string,
    filters: PartyListFilters = {},
  ): Promise<PartyResponse[]> {
    return this.databaseService.withTenant(tenantId, async (tx) => {
      const conditions = [eq(customers.tenantId, tenantId)];
      if (!filters.includeInactive) {
        conditions.push(eq(customers.isActive, true));
      }

      const rows = await tx
        .select()
        .from(customers)
        .where(and(...conditions))
        .orderBy(asc(customers.name));
      const balancesMap = await this.balanceService.computeCustomerBalancesMap(
        tx,
        tenantId,
      );

      return rows
        .filter((row) => matchesSearchFilter(row, filters.search))
        .map((row) => formatPartyRow(row, balancesMap.get(row.id) ?? 0))
        .filter((party) =>
          filters.hasBalanceOnly ? party.currentBalance > 0 : true,
        );
    });
  }

  async createCustomer(
    tenantId: string,
    rawInput: unknown,
    auth: AuthContext,
  ): Promise<PartyResponse> {
    const canManage = auth.permissions.has('parties:manage');
    const canSell = auth.permissions.has('pos:sell');
    if (!canManage && !canSell) {
      throw new ForbiddenException('لا تملك صلاحية إضافة عميل');
    }

    const parsed = createPartySchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات العميل غير صالحة',
        errors: parsed.error.flatten(),
      });
    }

    const input: CreatePartyInput = parsed.data;
    const openingBalance = canManage ? input.openingBalance : 0;
    const normalizedName = normalizeName(input.name);
    const phone = normalizeNullablePhone(input.phone);

    return this.databaseService.withTenant(tenantId, async (tx) => {
      try {
        const [inserted] = await tx
          .insert(customers)
          .values({
            tenantId,
            name: input.name,
            normalizedName,
            phone,
            address: input.address,
            openingBalance,
            notes: input.notes,
          })
          .returning();

        return formatPartyRow(inserted, openingBalance);
      } catch (err) {
        rethrowPartyUniqueConflict(err);
      }
    });
  }

  async updateCustomer(
    tenantId: string,
    customerId: string,
    rawInput: unknown,
  ): Promise<PartyResponse> {
    const parsed = updatePartySchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات تعديل العميل غير صالحة',
        errors: parsed.error.flatten(),
      });
    }

    const input: UpdatePartyInput = parsed.data;

    return this.databaseService.withTenant(tenantId, async (tx) => {
      if (input.openingBalance !== undefined || input.isActive === false) {
        await this.balanceService.lockCustomer(tx, tenantId, customerId);
      }

      const [existing] = await tx
        .select()
        .from(customers)
        .where(
          and(eq(customers.tenantId, tenantId), eq(customers.id, customerId)),
        )
        .limit(1);

      if (!existing) {
        throw new NotFoundException('العميل غير موجود');
      }

      const currentBalance = await this.balanceService.computeCustomerBalance(
        tx,
        tenantId,
        customerId,
      );

      let nextBalance = currentBalance;
      const existingOpening = parsePgBigInt(existing.openingBalance);
      if (
        input.openingBalance !== undefined &&
        input.openingBalance !== existingOpening
      ) {
        const candidateBalance =
          currentBalance - existingOpening + input.openingBalance;
        if (candidateBalance < 0) {
          throw new BadRequestException(
            'لا يمكن تعديل الرصيد الافتتاحي لأن المدفوعات المسجلة ستجعل الرصيد سالباً',
          );
        }
        nextBalance = candidateBalance;
      }

      if (input.isActive === false && nextBalance > 0) {
        throw new BadRequestException(
          'لا يمكن تعطيل العميل طالما عليه رصيد مديونية قائم',
        );
      }

      const patch: Partial<typeof customers.$inferInsert> = {
        updatedAt: new Date(),
      };
      if (input.name !== undefined) {
        patch.name = input.name;
        patch.normalizedName = normalizeName(input.name);
      }
      if (input.phone !== undefined) {
        patch.phone = normalizeNullablePhone(input.phone);
      }
      if (input.address !== undefined) {
        patch.address = input.address;
      }
      if (input.openingBalance !== undefined) {
        patch.openingBalance = input.openingBalance;
      }
      if (input.notes !== undefined) {
        patch.notes = input.notes;
      }
      if (input.isActive !== undefined) {
        patch.isActive = input.isActive;
      }

      try {
        const [updated] = await tx
          .update(customers)
          .set(patch)
          .where(
            and(eq(customers.tenantId, tenantId), eq(customers.id, customerId)),
          )
          .returning();

        return formatPartyRow(updated, nextBalance);
      } catch (err) {
        rethrowPartyUniqueConflict(err);
      }
    });
  }

  async getCustomerStatement(
    tenantId: string,
    customerId: string,
  ): Promise<PartyStatementResponse> {
    return this.databaseService.withTenant(tenantId, async (tx) => {
      const [customer] = await tx
        .select()
        .from(customers)
        .where(
          and(eq(customers.tenantId, tenantId), eq(customers.id, customerId)),
        )
        .limit(1);

      if (!customer) {
        throw new NotFoundException('العميل غير موجود');
      }

      const payments = await tx
        .select()
        .from(customerPayments)
        .where(
          and(
            eq(customerPayments.tenantId, tenantId),
            eq(customerPayments.customerId, customerId),
          ),
        )
        .orderBy(asc(customerPayments.date), asc(customerPayments.createdAt));
      const customerSales = await tx
        .select()
        .from(sales)
        .where(
          and(
            eq(sales.tenantId, tenantId),
            eq(sales.customerId, customerId),
          ),
        )
        .orderBy(asc(sales.date), asc(sales.createdAt));
      const customerSaleReturns = await tx
        .select()
        .from(saleReturns)
        .where(
          and(
            eq(saleReturns.tenantId, tenantId),
            eq(saleReturns.customerId, customerId),
          ),
        )
        .orderBy(asc(saleReturns.date), asc(saleReturns.createdAt));

      const settings = await this.balanceService.getTenantSettingsOrThrow(
        tx,
        tenantId,
      );
      const { entries, finalBalance } = buildCustomerStatementEntries(
        customer,
        payments,
        customerSales,
        customerSaleReturns,
        settings.timezone,
        settings.currencyLabel,
      );

      return {
        party: formatPartyRow(customer, finalBalance),
        entries,
      };
    });
  }

  async createCustomerPayment(
    tenantId: string,
    customerId: string,
    rawInput: unknown,
    auth: AuthContext,
    idempotencyKey?: string,
  ): Promise<PartyPaymentMutationResponse> {
    const parsed = createPartyPaymentSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات تحصيل العميل غير صالحة',
        errors: parsed.error.flatten(),
      });
    }

    const input: CreatePartyPaymentInput = parsed.data;

    return this.databaseService.withTenant(tenantId, async (tx) =>
      this.idempotencyService.execute(
        tx,
        {
          tenantId,
          idempotencyKey,
          method: 'POST',
          path: `/customers/${customerId}/payments`,
          payload: input,
          statusCode: 201,
        },
        async () => {
          await this.balanceService.lockSafes(tx, tenantId);
          await this.balanceService.lockCustomer(tx, tenantId, customerId);

          const settings = await this.balanceService.getTenantSettingsOrThrow(
            tx,
            tenantId,
          );
          this.balanceService.assertDateNotFuture(
            input.date,
            settings.timezone,
          );
          this.balanceService.assertSafeEnabled(input.safeType, settings);

          const currentCustomerBalance =
            await this.balanceService.computeCustomerBalance(
              tx,
              tenantId,
              customerId,
            );

          if (input.amount > currentCustomerBalance) {
            throw new BadRequestException(
              'مبلغ التحصيل يتجاوز مديونية العميل الحالية',
            );
          }

          const [inserted] = await tx
            .insert(customerPayments)
            .values({
              tenantId,
              customerId,
              safeType: input.safeType,
              amount: input.amount,
              date: input.date,
              notes: input.notes,
              createdByUserId: auth.userId,
            })
            .returning();

          return {
            payment: formatCustomerPaymentRow(inserted),
            currentBalance: currentCustomerBalance - input.amount,
          };
        },
      ),
    );
  }

  async cancelCustomerPayment(
    tenantId: string,
    customerId: string,
    paymentId: string,
    rawInput: unknown,
    auth: AuthContext,
  ): Promise<PartyPaymentMutationResponse> {
    const parsed = cancelRecordSchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات إلغاء التحصيل غير صالحة',
        errors: parsed.error.flatten(),
      });
    }

    const input: CancelRecordInput = parsed.data;

    return this.databaseService.withTenant(tenantId, async (tx) => {
      await this.balanceService.lockSafes(tx, tenantId);
      await this.balanceService.lockCustomer(tx, tenantId, customerId);

      const [payment] = await tx
        .select()
        .from(customerPayments)
        .where(
          and(
            eq(customerPayments.tenantId, tenantId),
            eq(customerPayments.customerId, customerId),
            eq(customerPayments.id, paymentId),
          ),
        )
        .limit(1);

      if (!payment) {
        throw new NotFoundException('دفعة العميل غير موجودة');
      }

      if (payment.cancelledAt !== null) {
        throw new BadRequestException('تم إلغاء هذه الدفعة مسبقاً');
      }

      if (payment.safeType === 'card') {
        const settings = await this.balanceService.getTenantSettingsOrThrow(
          tx,
          tenantId,
        );
        this.balanceService.assertSafeEnabled('card', settings);
      }

      const safeBalances = await this.balanceService.computeSafeBalances(
        tx,
        tenantId,
      );
      const amount = parsePgBigInt(payment.amount);
      if (safeBalances[payment.safeType as SafeType] < amount) {
        throw new BadRequestException(
          'لا يمكن إلغاء التحصيل لأن رصيد الخزنة الحالي غير كافٍ',
        );
      }

      const [updated] = await tx
        .update(customerPayments)
        .set({
          cancelledAt: new Date(),
          cancelledByUserId: auth.userId,
          cancelReason: input.reason || null,
        })
        .where(
          and(
            eq(customerPayments.tenantId, tenantId),
            eq(customerPayments.customerId, customerId),
            eq(customerPayments.id, paymentId),
          ),
        )
        .returning();

      const currentBalance = await this.balanceService.computeCustomerBalance(
        tx,
        tenantId,
        customerId,
      );

      return {
        payment: formatCustomerPaymentRow(updated),
        currentBalance,
      };
    });
  }

  async listSuppliers(
    tenantId: string,
    filters: PartyListFilters = {},
  ): Promise<PartyResponse[]> {
    return this.databaseService.withTenant(tenantId, async (tx) => {
      const conditions = [eq(suppliers.tenantId, tenantId)];
      if (!filters.includeInactive) {
        conditions.push(eq(suppliers.isActive, true));
      }

      const rows = await tx
        .select()
        .from(suppliers)
        .where(and(...conditions))
        .orderBy(asc(suppliers.name));
      const balancesMap = await this.balanceService.computeSupplierBalancesMap(
        tx,
        tenantId,
      );

      return rows
        .filter((row) => matchesSearchFilter(row, filters.search))
        .map((row) => formatPartyRow(row, balancesMap.get(row.id) ?? 0))
        .filter((party) =>
          filters.hasBalanceOnly ? party.currentBalance > 0 : true,
        );
    });
  }

  async createSupplier(
    tenantId: string,
    rawInput: unknown,
  ): Promise<PartyResponse> {
    const parsed = createPartySchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات المورد غير صالحة',
        errors: parsed.error.flatten(),
      });
    }

    const input: CreatePartyInput = parsed.data;
    const normalizedName = normalizeName(input.name);
    const phone = normalizeNullablePhone(input.phone);

    return this.databaseService.withTenant(tenantId, async (tx) => {
      try {
        const [inserted] = await tx
          .insert(suppliers)
          .values({
            tenantId,
            name: input.name,
            normalizedName,
            phone,
            address: input.address,
            openingBalance: input.openingBalance,
            notes: input.notes,
          })
          .returning();

        return formatPartyRow(inserted, input.openingBalance);
      } catch (err) {
        rethrowPartyUniqueConflict(err);
      }
    });
  }

  async updateSupplier(
    tenantId: string,
    supplierId: string,
    rawInput: unknown,
  ): Promise<PartyResponse> {
    const parsed = updatePartySchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات تعديل المورد غير صالحة',
        errors: parsed.error.flatten(),
      });
    }

    const input: UpdatePartyInput = parsed.data;

    return this.databaseService.withTenant(tenantId, async (tx) => {
      if (input.openingBalance !== undefined || input.isActive === false) {
        await this.balanceService.lockSupplier(tx, tenantId, supplierId);
      }

      const [existing] = await tx
        .select()
        .from(suppliers)
        .where(
          and(eq(suppliers.tenantId, tenantId), eq(suppliers.id, supplierId)),
        )
        .limit(1);

      if (!existing) {
        throw new NotFoundException('المورد غير موجود');
      }

      const currentBalance = await this.balanceService.computeSupplierBalance(
        tx,
        tenantId,
        supplierId,
      );

      let nextBalance = currentBalance;
      const existingOpening = parsePgBigInt(existing.openingBalance);
      if (
        input.openingBalance !== undefined &&
        input.openingBalance !== existingOpening
      ) {
        const candidateBalance =
          currentBalance - existingOpening + input.openingBalance;
        if (candidateBalance < 0) {
          throw new BadRequestException(
            'لا يمكن تعديل الرصيد الافتتاحي لأن المدفوعات المسجلة ستجعل الرصيد سالباً',
          );
        }
        nextBalance = candidateBalance;
      }

      if (input.isActive === false && nextBalance > 0) {
        throw new BadRequestException(
          'لا يمكن تعطيل المورد طالما له رصيد مستحق قائم',
        );
      }

      const patch: Partial<typeof suppliers.$inferInsert> = {
        updatedAt: new Date(),
      };
      if (input.name !== undefined) {
        patch.name = input.name;
        patch.normalizedName = normalizeName(input.name);
      }
      if (input.phone !== undefined) {
        patch.phone = normalizeNullablePhone(input.phone);
      }
      if (input.address !== undefined) {
        patch.address = input.address;
      }
      if (input.openingBalance !== undefined) {
        patch.openingBalance = input.openingBalance;
      }
      if (input.notes !== undefined) {
        patch.notes = input.notes;
      }
      if (input.isActive !== undefined) {
        patch.isActive = input.isActive;
      }

      try {
        const [updated] = await tx
          .update(suppliers)
          .set(patch)
          .where(
            and(eq(suppliers.tenantId, tenantId), eq(suppliers.id, supplierId)),
          )
          .returning();

        return formatPartyRow(updated, nextBalance);
      } catch (err) {
        rethrowPartyUniqueConflict(err);
      }
    });
  }

  async getSupplierStatement(
    tenantId: string,
    supplierId: string,
  ): Promise<PartyStatementResponse> {
    return this.databaseService.withTenant(tenantId, async (tx) => {
      const [supplier] = await tx
        .select()
        .from(suppliers)
        .where(
          and(eq(suppliers.tenantId, tenantId), eq(suppliers.id, supplierId)),
        )
        .limit(1);

      if (!supplier) {
        throw new NotFoundException('المورد غير موجود');
      }

      const payments = await tx
        .select()
        .from(supplierPayments)
        .where(
          and(
            eq(supplierPayments.tenantId, tenantId),
            eq(supplierPayments.supplierId, supplierId),
          ),
        )
        .orderBy(asc(supplierPayments.date), asc(supplierPayments.createdAt));
      const supplierPurchases = await tx
        .select()
        .from(purchases)
        .where(
          and(
            eq(purchases.tenantId, tenantId),
            eq(purchases.supplierId, supplierId),
          ),
        )
        .orderBy(asc(purchases.date), asc(purchases.createdAt));
      const supplierPurchaseReturns = await tx
        .select()
        .from(purchaseReturns)
        .where(
          and(
            eq(purchaseReturns.tenantId, tenantId),
            eq(purchaseReturns.supplierId, supplierId),
          ),
        )
        .orderBy(asc(purchaseReturns.date), asc(purchaseReturns.createdAt));

      const settings = await this.balanceService.getTenantSettingsOrThrow(
        tx,
        tenantId,
      );
      const { entries, finalBalance } = buildSupplierStatementEntries(
        supplier,
        payments,
        supplierPurchases,
        supplierPurchaseReturns,
        settings.timezone,
        settings.currencyLabel,
      );

      return {
        party: formatPartyRow(supplier, finalBalance),
        entries,
      };
    });
  }

  async createSupplierPayment(
    tenantId: string,
    supplierId: string,
    rawInput: unknown,
    auth: AuthContext,
    idempotencyKey?: string,
  ): Promise<PartyPaymentMutationResponse> {
    const parsed = createPartyPaymentSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات سداد المورد غير صالحة',
        errors: parsed.error.flatten(),
      });
    }

    const input: CreatePartyPaymentInput = parsed.data;

    return this.databaseService.withTenant(tenantId, async (tx) =>
      this.idempotencyService.execute(
        tx,
        {
          tenantId,
          idempotencyKey,
          method: 'POST',
          path: `/suppliers/${supplierId}/payments`,
          payload: input,
          statusCode: 201,
        },
        async () => {
          await this.balanceService.lockSafes(tx, tenantId);
          await this.balanceService.lockSupplier(tx, tenantId, supplierId);

          const settings = await this.balanceService.getTenantSettingsOrThrow(
            tx,
            tenantId,
          );
          this.balanceService.assertDateNotFuture(
            input.date,
            settings.timezone,
          );
          this.balanceService.assertSafeEnabled(input.safeType, settings);

          const currentSupplierBalance =
            await this.balanceService.computeSupplierBalance(
              tx,
              tenantId,
              supplierId,
            );
          const safeBalances = await this.balanceService.computeSafeBalances(
            tx,
            tenantId,
          );

          if (input.amount > currentSupplierBalance) {
            throw new BadRequestException(
              'مبلغ السداد يتجاوز مستحقات المورد الحالية',
            );
          }

          if (safeBalances[input.safeType] < input.amount) {
            throw new BadRequestException(
              'رصيد الخزنة المختارة غير كافٍ لإتمام السداد',
            );
          }

          const [inserted] = await tx
            .insert(supplierPayments)
            .values({
              tenantId,
              supplierId,
              safeType: input.safeType,
              amount: input.amount,
              date: input.date,
              notes: input.notes,
              createdByUserId: auth.userId,
            })
            .returning();

          return {
            payment: formatSupplierPaymentRow(inserted),
            currentBalance: currentSupplierBalance - input.amount,
          };
        },
      ),
    );
  }

  async cancelSupplierPayment(
    tenantId: string,
    supplierId: string,
    paymentId: string,
    rawInput: unknown,
    auth: AuthContext,
  ): Promise<PartyPaymentMutationResponse> {
    const parsed = cancelRecordSchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات إلغاء السداد غير صالحة',
        errors: parsed.error.flatten(),
      });
    }

    const input: CancelRecordInput = parsed.data;

    return this.databaseService.withTenant(tenantId, async (tx) => {
      await this.balanceService.lockSafes(tx, tenantId);
      await this.balanceService.lockSupplier(tx, tenantId, supplierId);

      const [payment] = await tx
        .select()
        .from(supplierPayments)
        .where(
          and(
            eq(supplierPayments.tenantId, tenantId),
            eq(supplierPayments.supplierId, supplierId),
            eq(supplierPayments.id, paymentId),
          ),
        )
        .limit(1);

      if (!payment) {
        throw new NotFoundException('دفعة المورد غير موجودة');
      }

      if (payment.cancelledAt !== null) {
        throw new BadRequestException('تم إلغاء هذه الدفعة مسبقاً');
      }

      if (payment.safeType === 'card') {
        const settings = await this.balanceService.getTenantSettingsOrThrow(
          tx,
          tenantId,
        );
        this.balanceService.assertSafeEnabled('card', settings);
      }

      const [updated] = await tx
        .update(supplierPayments)
        .set({
          cancelledAt: new Date(),
          cancelledByUserId: auth.userId,
          cancelReason: input.reason || null,
        })
        .where(
          and(
            eq(supplierPayments.tenantId, tenantId),
            eq(supplierPayments.supplierId, supplierId),
            eq(supplierPayments.id, paymentId),
          ),
        )
        .returning();

      const currentBalance = await this.balanceService.computeSupplierBalance(
        tx,
        tenantId,
        supplierId,
      );

      return {
        payment: formatSupplierPaymentRow(updated),
        currentBalance,
      };
    });
  }
}
