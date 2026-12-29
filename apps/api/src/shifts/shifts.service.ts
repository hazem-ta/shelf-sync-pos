import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type CloseShiftInput,
  closeShiftSchema,
  type OpenShiftInput,
  openShiftSchema,
  type ShiftResponse,
  type ShiftStatus,
} from '@shelf-sync/shared';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { AuthContext } from '../auth/auth.types';
import {
  DatabaseService,
  type TenantTransaction,
} from '../database/database.service';
import { acquireAdvisoryLock, parsePgBigInt } from '../database/pg-helpers';
import { type CashierShiftRow, cashierShifts } from '../database/schema';

export interface ShiftWindowMetrics {
  salesCount: number;
  salesTotal: number;
  cashSalesTotal: number;
  walletSalesTotal: number;
  cardSalesTotal: number;
  creditSalesTotal: number;
  cashCustomerPaymentsTotal: number;
  cashReturnsTotal: number;
  cashExpensesTotal: number;
}

@Injectable()
export class ShiftsService {
  constructor(
    @Inject(DatabaseService) private readonly databaseService: DatabaseService,
  ) {}

  private async getDbClockTimestamp(tx: TenantTransaction): Promise<Date> {
    const res = await tx.execute<{ now: Date | string }>(
      sql`SELECT clock_timestamp() AS now`,
    );
    const raw = res.rows[0]?.now;
    if (raw instanceof Date) {
      return raw;
    }
    return raw ? new Date(raw) : new Date();
  }

  async computeShiftWindowMetrics(
    tx: TenantTransaction,
    tenantId: string,
    cashierUserId: string,
    openedAt: Date,
    endTime: Date,
  ): Promise<ShiftWindowMetrics> {
    const result = await tx.execute<{
      sales_count: string;
      sales_total: string;
      cash_sales_total: string;
      wallet_sales_total: string;
      card_sales_total: string;
      credit_sales_total: string;
      cash_customer_payments_total: string;
      cash_returns_total: string;
      cash_expenses_total: string;
    }>(sql`
      WITH
        s_agg AS (
          SELECT
            COUNT(*) AS sales_count,
            COALESCE(SUM(s.total), 0) AS sales_total,
            COALESCE(SUM(s.paid_cash), 0) AS cash_sales_total,
            COALESCE(SUM(s.paid_wallet), 0) AS wallet_sales_total,
            COALESCE(SUM(s.paid_card), 0) AS card_sales_total,
            COALESCE(SUM(s.remaining_amount), 0) AS credit_sales_total
          FROM sales s
          WHERE s.tenant_id = ${tenantId}
            AND s.created_by_user_id = ${cashierUserId}
            AND s.cancelled_at IS NULL
            AND s.created_at >= ${openedAt}
            AND s.created_at <= ${endTime}
        ),
        cp_agg AS (
          SELECT COALESCE(SUM(cp.amount), 0) AS total
          FROM customer_payments cp
          WHERE cp.tenant_id = ${tenantId}
            AND cp.created_by_user_id = ${cashierUserId}
            AND cp.cancelled_at IS NULL
            AND cp.safe_type = 'cash'
            AND cp.created_at >= ${openedAt}
            AND cp.created_at <= ${endTime}
        ),
        sr_agg AS (
          SELECT COALESCE(SUM(sr.cash_refund), 0) AS total
          FROM sale_returns sr
          WHERE sr.tenant_id = ${tenantId}
            AND sr.created_by_user_id = ${cashierUserId}
            AND sr.cancelled_at IS NULL
            AND sr.refund_safe_type = 'cash'
            AND sr.cash_refund > 0
            AND sr.created_at >= ${openedAt}
            AND sr.created_at <= ${endTime}
        ),
        e_agg AS (
          SELECT COALESCE(SUM(e.amount), 0) AS total
          FROM expenses e
          WHERE e.tenant_id = ${tenantId}
            AND e.created_by_user_id = ${cashierUserId}
            AND e.cancelled_at IS NULL
            AND e.safe_type = 'cash'
            AND e.created_at >= ${openedAt}
            AND e.created_at <= ${endTime}
        )
      SELECT
        s_agg.sales_count::bigint::text AS sales_count,
        s_agg.sales_total::bigint::text AS sales_total,
        s_agg.cash_sales_total::bigint::text AS cash_sales_total,
        s_agg.wallet_sales_total::bigint::text AS wallet_sales_total,
        s_agg.card_sales_total::bigint::text AS card_sales_total,
        s_agg.credit_sales_total::bigint::text AS credit_sales_total,
        cp_agg.total::bigint::text AS cash_customer_payments_total,
        sr_agg.total::bigint::text AS cash_returns_total,
        e_agg.total::bigint::text AS cash_expenses_total
      FROM s_agg
      CROSS JOIN cp_agg
      CROSS JOIN sr_agg
      CROSS JOIN e_agg
    `);

    const row = result.rows[0];
    return {
      salesCount: parsePgBigInt(row?.sales_count),
      salesTotal: parsePgBigInt(row?.sales_total),
      cashSalesTotal: parsePgBigInt(row?.cash_sales_total),
      walletSalesTotal: parsePgBigInt(row?.wallet_sales_total),
      cardSalesTotal: parsePgBigInt(row?.card_sales_total),
      creditSalesTotal: parsePgBigInt(row?.credit_sales_total),
      cashCustomerPaymentsTotal: parsePgBigInt(
        row?.cash_customer_payments_total,
      ),
      cashReturnsTotal: parsePgBigInt(row?.cash_returns_total),
      cashExpensesTotal: parsePgBigInt(row?.cash_expenses_total),
    };
  }

  private formatClosedShift(row: CashierShiftRow): ShiftResponse {
    return {
      id: row.id,
      cashierUserId: row.cashierUserId,
      status: row.status as ShiftStatus,
      openingFloat: parsePgBigInt(row.openingFloat),
      openedAt: row.openedAt.toISOString(),
      closedAt: row.closedAt ? row.closedAt.toISOString() : null,
      closedByUserId: row.closedByUserId ?? null,
      expectedCash: parsePgBigInt(row.expectedCash),
      countedCash:
        row.countedCash !== null ? parsePgBigInt(row.countedCash) : null,
      varianceAmount:
        row.varianceAmount !== null ? parsePgBigInt(row.varianceAmount) : null,
      salesCount: row.salesCount ?? 0,
      salesTotal: parsePgBigInt(row.salesTotal),
      cashSalesTotal: parsePgBigInt(row.cashSalesTotal),
      walletSalesTotal: parsePgBigInt(row.walletSalesTotal),
      cardSalesTotal: parsePgBigInt(row.cardSalesTotal),
      creditSalesTotal: parsePgBigInt(row.creditSalesTotal),
      cashCustomerPaymentsTotal: parsePgBigInt(row.cashCustomerPaymentsTotal),
      cashReturnsTotal: parsePgBigInt(row.cashReturnsTotal),
      cashExpensesTotal: parsePgBigInt(row.cashExpensesTotal),
      notes: row.notes,
      closingNotes: row.closingNotes,
    };
  }

  private formatOpenShift(
    row: CashierShiftRow,
    metrics: ShiftWindowMetrics,
  ): ShiftResponse {
    const openingFloat = parsePgBigInt(row.openingFloat);
    const expectedCash =
      openingFloat +
      metrics.cashSalesTotal +
      metrics.cashCustomerPaymentsTotal -
      metrics.cashReturnsTotal -
      metrics.cashExpensesTotal;

    return {
      id: row.id,
      cashierUserId: row.cashierUserId,
      status: 'open',
      openingFloat,
      openedAt: row.openedAt.toISOString(),
      closedAt: null,
      closedByUserId: null,
      expectedCash,
      countedCash: null,
      varianceAmount: null,
      ...metrics,
      notes: row.notes,
      closingNotes: row.closingNotes,
    };
  }

  async listShifts(
    tenantId: string,
    auth: AuthContext,
  ): Promise<ShiftResponse[]> {
    const canViewAll = auth.permissions.has('reports:operational');
    return this.databaseService.withTenant(tenantId, async (tx) => {
      const conditions = [eq(cashierShifts.tenantId, tenantId)];
      if (!canViewAll) {
        conditions.push(eq(cashierShifts.cashierUserId, auth.userId));
      }

      const rows = await tx
        .select()
        .from(cashierShifts)
        .where(and(...conditions))
        .orderBy(desc(cashierShifts.openedAt))
        .limit(100);

      const hasOpenShifts = rows.some((row) => row.status === 'open');
      const now = hasOpenShifts ? await this.getDbClockTimestamp(tx) : new Date();
      const results: ShiftResponse[] = [];
      for (const row of rows) {
        if (row.status === 'open') {
          const metrics = await this.computeShiftWindowMetrics(
            tx,
            tenantId,
            row.cashierUserId,
            row.openedAt,
            now,
          );
          results.push(this.formatOpenShift(row, metrics));
        } else {
          results.push(this.formatClosedShift(row));
        }
      }
      return results;
    });
  }

  async getActiveShiftInTx(
    tx: TenantTransaction,
    tenantId: string,
    userId: string,
  ): Promise<ShiftResponse | null> {
    const [row] = await tx
      .select()
      .from(cashierShifts)
      .where(
        and(
          eq(cashierShifts.tenantId, tenantId),
          eq(cashierShifts.cashierUserId, userId),
          eq(cashierShifts.status, 'open'),
        ),
      )
      .limit(1);

    if (!row) {
      return null;
    }

    const now = await this.getDbClockTimestamp(tx);
    const metrics = await this.computeShiftWindowMetrics(
      tx,
      tenantId,
      row.cashierUserId,
      row.openedAt,
      now,
    );
    return this.formatOpenShift(row, metrics);
  }

  async getActiveShift(
    tenantId: string,
    auth: AuthContext,
  ): Promise<ShiftResponse | null> {
    return this.databaseService.withTenant(tenantId, (tx) =>
      this.getActiveShiftInTx(tx, tenantId, auth.userId),
    );
  }

  async openShift(
    tenantId: string,
    rawInput: unknown,
    auth: AuthContext,
  ): Promise<ShiftResponse> {
    const parsed = openShiftSchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات فتح الوردية غير صالحة',
        errors: parsed.error.flatten(),
      });
    }

    const input: OpenShiftInput = parsed.data;

    return this.databaseService.withTenant(tenantId, async (tx) => {
      await acquireAdvisoryLock(tx, `shift-open:${tenantId}:${auth.userId}`);

      const [existing] = await tx
        .select({ id: cashierShifts.id })
        .from(cashierShifts)
        .where(
          and(
            eq(cashierShifts.tenantId, tenantId),
            eq(cashierShifts.cashierUserId, auth.userId),
            eq(cashierShifts.status, 'open'),
          ),
        )
        .limit(1);

      if (existing) {
        throw new ConflictException('لديك وردية مفتوحة بالفعل');
      }

      const [inserted] = await tx
        .insert(cashierShifts)
        .values({
          tenantId,
          cashierUserId: auth.userId,
          status: 'open',
          openingFloat: input.openingFloat,
          notes: input.notes,
        })
        .returning();

      return this.formatOpenShift(inserted, {
        salesCount: 0,
        salesTotal: 0,
        cashSalesTotal: 0,
        walletSalesTotal: 0,
        cardSalesTotal: 0,
        creditSalesTotal: 0,
        cashCustomerPaymentsTotal: 0,
        cashReturnsTotal: 0,
        cashExpensesTotal: 0,
      });
    });
  }

  async closeShift(
    tenantId: string,
    shiftId: string,
    rawInput: unknown,
    auth: AuthContext,
  ): Promise<ShiftResponse> {
    const parsed = closeShiftSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات إغلاق الوردية غير صالحة',
        errors: parsed.error.flatten(),
      });
    }

    const input: CloseShiftInput = parsed.data;

    return this.databaseService.withTenant(tenantId, async (tx) => {
      // Canonical lock order: safes -> shift (serializes against in-flight cash sales/payments/returns/expenses)
      await acquireAdvisoryLock(tx, `safes:${tenantId}`);
      await acquireAdvisoryLock(tx, `shift:${tenantId}:${shiftId}`);

      const [existing] = await tx
        .select()
        .from(cashierShifts)
        .where(
          and(
            eq(cashierShifts.tenantId, tenantId),
            eq(cashierShifts.id, shiftId),
          ),
        )
        .limit(1);

      if (!existing) {
        throw new NotFoundException('الوردية غير موجودة');
      }

      const isOwnerOfShift = existing.cashierUserId === auth.userId;
      const canCloseAny = auth.permissions.has('reports:operational');
      if (!isOwnerOfShift && !canCloseAny) {
        throw new ForbiddenException('لا تملك صلاحية إغلاق وردية مستخدم آخر');
      }

      if (existing.status !== 'open') {
        throw new BadRequestException('تم إغلاق هذه الوردية مسبقاً');
      }

      const closedAt = await this.getDbClockTimestamp(tx);
      const metrics = await this.computeShiftWindowMetrics(
        tx,
        tenantId,
        existing.cashierUserId,
        existing.openedAt,
        closedAt,
      );

      const openingFloat = parsePgBigInt(existing.openingFloat);
      const expectedCash =
        openingFloat +
        metrics.cashSalesTotal +
        metrics.cashCustomerPaymentsTotal -
        metrics.cashReturnsTotal -
        metrics.cashExpensesTotal;
      const varianceAmount = input.countedCash - expectedCash;

      const [updated] = await tx
        .update(cashierShifts)
        .set({
          status: 'closed',
          closedAt,
          closedByUserId: auth.userId,
          expectedCash,
          countedCash: input.countedCash,
          varianceAmount,
          salesCount: metrics.salesCount,
          salesTotal: metrics.salesTotal,
          cashSalesTotal: metrics.cashSalesTotal,
          walletSalesTotal: metrics.walletSalesTotal,
          cardSalesTotal: metrics.cardSalesTotal,
          creditSalesTotal: metrics.creditSalesTotal,
          cashCustomerPaymentsTotal: metrics.cashCustomerPaymentsTotal,
          cashReturnsTotal: metrics.cashReturnsTotal,
          cashExpensesTotal: metrics.cashExpensesTotal,
          closingNotes: input.closingNotes,
        })
        .where(
          and(
            eq(cashierShifts.tenantId, tenantId),
            eq(cashierShifts.id, shiftId),
          ),
        )
        .returning();

      return this.formatClosedShift(updated);
    });
  }
}
