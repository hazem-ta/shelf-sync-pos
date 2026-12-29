import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type CancelRecordInput,
  cancelRecordSchema,
  type CreateExpenseInput,
  type CreateOwnerTransactionInput,
  type CreateSafeTransferInput,
  createExpenseSchema,
  createOwnerTransactionSchema,
  createSafeTransferSchema,
  type ExpenseResponse,
  type OwnerTransactionResponse,
  type OwnerTransactionType,
  type SafeBalances,
  type SafesSummaryResponse,
  type SafeTransferResponse,
  type SafeType,
  type UpdateSafeOpeningBalancesInput,
  updateSafeOpeningBalancesSchema,
} from '@shelf-sync/shared';
import { and, desc, eq } from 'drizzle-orm';
import type { AuthContext } from '../auth/auth.types';
import { DatabaseService } from '../database/database.service';
import { parsePgBigInt } from '../database/pg-helpers';
import {
  type ExpenseRow,
  expenses,
  type OwnerTransactionRow,
  ownerTransactions,
  type SafeTransferRow,
  safeTransfers,
  tenantSettings,
} from '../database/schema';
import { BalanceService } from '../domain/balance.service';
import { IdempotencyService } from '../domain/idempotency.service';

export interface OpeningBalancesUpdateResponse {
  balances: SafeBalances;
  cardSafeEnabled: boolean;
  openingBalances: {
    cash: number;
    wallet: number;
    card: number;
  };
}

function formatExpenseRow(row: ExpenseRow): ExpenseResponse {
  return {
    id: row.id,
    safeType: row.safeType as SafeType,
    category: row.category,
    amount: parsePgBigInt(row.amount),
    date: row.date,
    notes: row.notes,
    createdByUserId: row.createdByUserId,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    cancelReason: row.cancelReason ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function formatTransferRow(row: SafeTransferRow): SafeTransferResponse {
  return {
    id: row.id,
    fromSafeType: row.fromSafeType as SafeType,
    toSafeType: row.toSafeType as SafeType,
    amount: parsePgBigInt(row.amount),
    date: row.date,
    notes: row.notes,
    createdByUserId: row.createdByUserId,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    cancelReason: row.cancelReason ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function formatOwnerTransactionRow(
  row: OwnerTransactionRow,
): OwnerTransactionResponse {
  return {
    id: row.id,
    type: row.type as OwnerTransactionType,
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

@Injectable()
export class SafesService {
  constructor(
    @Inject(DatabaseService) private readonly databaseService: DatabaseService,
    @Inject(BalanceService) private readonly balanceService: BalanceService,
    @Inject(IdempotencyService)
    private readonly idempotencyService: IdempotencyService,
  ) {}

  async getSummary(
    tenantId: string,
    auth: AuthContext,
  ): Promise<SafesSummaryResponse> {
    const canManageSafes = auth.permissions.has('safes:manage');

    return this.databaseService.withTenant(tenantId, async (tx) => {
      const balances = await this.balanceService.computeSafeBalances(
        tx,
        tenantId,
      );
      const settings = await this.balanceService.getTenantSettingsOrThrow(
        tx,
        tenantId,
      );
      const expenseRows = await tx
        .select()
        .from(expenses)
        .where(eq(expenses.tenantId, tenantId))
        .orderBy(desc(expenses.date), desc(expenses.createdAt))
        .limit(100);
      const transferRows = await tx
        .select()
        .from(safeTransfers)
        .where(eq(safeTransfers.tenantId, tenantId))
        .orderBy(desc(safeTransfers.date), desc(safeTransfers.createdAt))
        .limit(100);
      const ownerRows = canManageSafes
        ? await tx
            .select()
            .from(ownerTransactions)
            .where(eq(ownerTransactions.tenantId, tenantId))
            .orderBy(
              desc(ownerTransactions.date),
              desc(ownerTransactions.createdAt),
            )
            .limit(100)
        : null;

      return {
        balances,
        cardSafeEnabled: settings.cardSafeEnabled,
        openingBalances: canManageSafes
          ? {
              cash: parsePgBigInt(settings.openingCashBalance),
              wallet: parsePgBigInt(settings.openingWalletBalance),
              card: parsePgBigInt(settings.openingCardBalance),
            }
          : null,
        expenses: expenseRows.map(formatExpenseRow),
        transfers: transferRows.map(formatTransferRow),
        ownerTransactions: ownerRows
          ? ownerRows.map(formatOwnerTransactionRow)
          : null,
      };
    });
  }

  async updateOpeningBalances(
    tenantId: string,
    rawInput: unknown,
  ): Promise<OpeningBalancesUpdateResponse> {
    const parsed = updateSafeOpeningBalancesSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات الأرصدة الافتتاحية للخزن غير صالحة',
        errors: parsed.error.flatten(),
      });
    }

    const input: UpdateSafeOpeningBalancesInput = parsed.data;

    return this.databaseService.withTenant(tenantId, async (tx) => {
      await this.balanceService.lockSafes(tx, tenantId);

      const settings = await this.balanceService.getTenantSettingsOrThrow(
        tx,
        tenantId,
      );
      const balances = await this.balanceService.computeSafeBalances(
        tx,
        tenantId,
      );

      const newCash =
        balances.cash -
        parsePgBigInt(settings.openingCashBalance) +
        input.openingCashBalance;
      const newWallet =
        balances.wallet -
        parsePgBigInt(settings.openingWalletBalance) +
        input.openingWalletBalance;
      const newCard =
        balances.card -
        parsePgBigInt(settings.openingCardBalance) +
        input.openingCardBalance;

      if (newCash < 0 || newWallet < 0 || newCard < 0) {
        throw new BadRequestException(
          'لا يمكن تعديل الأرصدة الافتتاحية لأن العمليات المسجلة ستجعل رصيد إحدى الخزن سالباً',
        );
      }

      if (!input.cardSafeEnabled && newCard !== 0) {
        throw new BadRequestException(
          'لا يمكن تعطيل خزنة البطاقات طالما يوجد بها رصيد',
        );
      }

      await tx
        .update(tenantSettings)
        .set({
          openingCashBalance: input.openingCashBalance,
          openingWalletBalance: input.openingWalletBalance,
          openingCardBalance: input.openingCardBalance,
          cardSafeEnabled: input.cardSafeEnabled,
          updatedAt: new Date(),
        })
        .where(eq(tenantSettings.tenantId, tenantId));

      return {
        balances: {
          cash: newCash,
          wallet: newWallet,
          card: newCard,
          total: newCash + newWallet + newCard,
        },
        cardSafeEnabled: input.cardSafeEnabled,
        openingBalances: {
          cash: input.openingCashBalance,
          wallet: input.openingWalletBalance,
          card: input.openingCardBalance,
        },
      };
    });
  }

  async createExpense(
    tenantId: string,
    rawInput: unknown,
    auth: AuthContext,
    idempotencyKey?: string,
  ): Promise<ExpenseResponse> {
    const parsed = createExpenseSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات المصروف غير صالحة',
        errors: parsed.error.flatten(),
      });
    }

    const input: CreateExpenseInput = parsed.data;

    return this.databaseService.withTenant(tenantId, async (tx) =>
      this.idempotencyService.execute(
        tx,
        {
          tenantId,
          idempotencyKey,
          method: 'POST',
          path: '/safes/expenses',
          payload: input,
          statusCode: 201,
        },
        async () => {
          await this.balanceService.lockSafes(tx, tenantId);
          const settings = await this.balanceService.getTenantSettingsOrThrow(
            tx,
            tenantId,
          );
          this.balanceService.assertDateNotFuture(
            input.date,
            settings.timezone,
          );
          this.balanceService.assertSafeEnabled(input.safeType, settings);

          const balances = await this.balanceService.computeSafeBalances(
            tx,
            tenantId,
          );

          if (balances[input.safeType] < input.amount) {
            throw new BadRequestException(
              'رصيد الخزنة المختارة غير كافٍ لتسجيل المصروف',
            );
          }

          const [inserted] = await tx
            .insert(expenses)
            .values({
              tenantId,
              safeType: input.safeType,
              category: input.category,
              amount: input.amount,
              date: input.date,
              notes: input.notes,
              createdByUserId: auth.userId,
            })
            .returning();

          return formatExpenseRow(inserted);
        },
      ),
    );
  }

  async cancelExpense(
    tenantId: string,
    expenseId: string,
    rawInput: unknown,
    auth: AuthContext,
  ): Promise<ExpenseResponse> {
    const parsed = cancelRecordSchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات إلغاء المصروف غير صالحة',
        errors: parsed.error.flatten(),
      });
    }

    const input: CancelRecordInput = parsed.data;

    return this.databaseService.withTenant(tenantId, async (tx) => {
      await this.balanceService.lockSafes(tx, tenantId);

      const [existing] = await tx
        .select()
        .from(expenses)
        .where(
          and(eq(expenses.tenantId, tenantId), eq(expenses.id, expenseId)),
        )
        .limit(1);

      if (!existing) {
        throw new NotFoundException('المصروف غير موجود');
      }

      if (existing.cancelledAt !== null) {
        throw new BadRequestException('تم إلغاء هذا المصروف مسبقاً');
      }

      if (existing.safeType === 'card') {
        const settings = await this.balanceService.getTenantSettingsOrThrow(
          tx,
          tenantId,
        );
        this.balanceService.assertSafeEnabled('card', settings);
      }

      const [updated] = await tx
        .update(expenses)
        .set({
          cancelledAt: new Date(),
          cancelledByUserId: auth.userId,
          cancelReason: input.reason || null,
        })
        .where(
          and(eq(expenses.tenantId, tenantId), eq(expenses.id, expenseId)),
        )
        .returning();

      return formatExpenseRow(updated);
    });
  }

  async createTransfer(
    tenantId: string,
    rawInput: unknown,
    auth: AuthContext,
    idempotencyKey?: string,
  ): Promise<SafeTransferResponse> {
    const parsed = createSafeTransferSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات التحويل بين الخزن غير صالحة',
        errors: parsed.error.flatten(),
      });
    }

    const input: CreateSafeTransferInput = parsed.data;

    return this.databaseService.withTenant(tenantId, async (tx) =>
      this.idempotencyService.execute(
        tx,
        {
          tenantId,
          idempotencyKey,
          method: 'POST',
          path: '/safes/transfers',
          payload: input,
          statusCode: 201,
        },
        async () => {
          await this.balanceService.lockSafes(tx, tenantId);
          const settings = await this.balanceService.getTenantSettingsOrThrow(
            tx,
            tenantId,
          );
          this.balanceService.assertDateNotFuture(
            input.date,
            settings.timezone,
          );
          this.balanceService.assertSafeEnabled(input.fromSafeType, settings);
          this.balanceService.assertSafeEnabled(input.toSafeType, settings);

          const balances = await this.balanceService.computeSafeBalances(
            tx,
            tenantId,
          );

          if (balances[input.fromSafeType] < input.amount) {
            throw new BadRequestException(
              'رصيد الخزنة المحوّل منها غير كافٍ لإتمام التحويل',
            );
          }

          const [inserted] = await tx
            .insert(safeTransfers)
            .values({
              tenantId,
              fromSafeType: input.fromSafeType,
              toSafeType: input.toSafeType,
              amount: input.amount,
              date: input.date,
              notes: input.notes,
              createdByUserId: auth.userId,
            })
            .returning();

          return formatTransferRow(inserted);
        },
      ),
    );
  }

  async cancelTransfer(
    tenantId: string,
    transferId: string,
    rawInput: unknown,
    auth: AuthContext,
  ): Promise<SafeTransferResponse> {
    const parsed = cancelRecordSchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات إلغاء التحويل غير صالحة',
        errors: parsed.error.flatten(),
      });
    }

    const input: CancelRecordInput = parsed.data;

    return this.databaseService.withTenant(tenantId, async (tx) => {
      await this.balanceService.lockSafes(tx, tenantId);

      const [existing] = await tx
        .select()
        .from(safeTransfers)
        .where(
          and(
            eq(safeTransfers.tenantId, tenantId),
            eq(safeTransfers.id, transferId),
          ),
        )
        .limit(1);

      if (!existing) {
        throw new NotFoundException('التحويل غير موجود');
      }

      if (existing.cancelledAt !== null) {
        throw new BadRequestException('تم إلغاء هذا التحويل مسبقاً');
      }

      if (existing.fromSafeType === 'card') {
        const settings = await this.balanceService.getTenantSettingsOrThrow(
          tx,
          tenantId,
        );
        this.balanceService.assertSafeEnabled('card', settings);
      }

      const balances = await this.balanceService.computeSafeBalances(
        tx,
        tenantId,
      );
      const amount = parsePgBigInt(existing.amount);
      if (balances[existing.toSafeType as SafeType] < amount) {
        throw new BadRequestException(
          'لا يمكن إلغاء التحويل لأن رصيد الخزنة المحوّل إليها الحالي غير كافٍ',
        );
      }

      const [updated] = await tx
        .update(safeTransfers)
        .set({
          cancelledAt: new Date(),
          cancelledByUserId: auth.userId,
          cancelReason: input.reason || null,
        })
        .where(
          and(
            eq(safeTransfers.tenantId, tenantId),
            eq(safeTransfers.id, transferId),
          ),
        )
        .returning();

      return formatTransferRow(updated);
    });
  }

  async createOwnerTransaction(
    tenantId: string,
    rawInput: unknown,
    auth: AuthContext,
    idempotencyKey?: string,
  ): Promise<OwnerTransactionResponse> {
    const parsed = createOwnerTransactionSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات حركة المالك غير صالحة',
        errors: parsed.error.flatten(),
      });
    }

    const input: CreateOwnerTransactionInput = parsed.data;

    return this.databaseService.withTenant(tenantId, async (tx) =>
      this.idempotencyService.execute(
        tx,
        {
          tenantId,
          idempotencyKey,
          method: 'POST',
          path: '/safes/owner-transactions',
          payload: input,
          statusCode: 201,
        },
        async () => {
          await this.balanceService.lockSafes(tx, tenantId);
          const settings = await this.balanceService.getTenantSettingsOrThrow(
            tx,
            tenantId,
          );
          this.balanceService.assertDateNotFuture(
            input.date,
            settings.timezone,
          );
          this.balanceService.assertSafeEnabled(input.safeType, settings);

          if (input.type === 'withdrawal') {
            const balances = await this.balanceService.computeSafeBalances(
              tx,
              tenantId,
            );
            if (balances[input.safeType] < input.amount) {
              throw new BadRequestException(
                'رصيد الخزنة المختارة غير كافٍ لإتمام السحب',
              );
            }
          }

          const [inserted] = await tx
            .insert(ownerTransactions)
            .values({
              tenantId,
              type: input.type,
              safeType: input.safeType,
              amount: input.amount,
              date: input.date,
              notes: input.notes,
              createdByUserId: auth.userId,
            })
            .returning();

          return formatOwnerTransactionRow(inserted);
        },
      ),
    );
  }

  async cancelOwnerTransaction(
    tenantId: string,
    transactionId: string,
    rawInput: unknown,
    auth: AuthContext,
  ): Promise<OwnerTransactionResponse> {
    const parsed = cancelRecordSchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات إلغاء حركة المالك غير صالحة',
        errors: parsed.error.flatten(),
      });
    }

    const input: CancelRecordInput = parsed.data;

    return this.databaseService.withTenant(tenantId, async (tx) => {
      await this.balanceService.lockSafes(tx, tenantId);

      const [existing] = await tx
        .select()
        .from(ownerTransactions)
        .where(
          and(
            eq(ownerTransactions.tenantId, tenantId),
            eq(ownerTransactions.id, transactionId),
          ),
        )
        .limit(1);

      if (!existing) {
        throw new NotFoundException('حركة المالك غير موجودة');
      }

      if (existing.cancelledAt !== null) {
        throw new BadRequestException('تم إلغاء هذه الحركة مسبقاً');
      }

      if (existing.type === 'withdrawal' && existing.safeType === 'card') {
        const settings = await this.balanceService.getTenantSettingsOrThrow(
          tx,
          tenantId,
        );
        this.balanceService.assertSafeEnabled('card', settings);
      }

      if (existing.type === 'deposit') {
        const balances = await this.balanceService.computeSafeBalances(
          tx,
          tenantId,
        );
        const amount = parsePgBigInt(existing.amount);
        if (balances[existing.safeType as SafeType] < amount) {
          throw new BadRequestException(
            'لا يمكن إلغاء الإيداع لأن رصيد الخزنة الحالي غير كافٍ',
          );
        }
      }

      const [updated] = await tx
        .update(ownerTransactions)
        .set({
          cancelledAt: new Date(),
          cancelledByUserId: auth.userId,
          cancelReason: input.reason || null,
        })
        .where(
          and(
            eq(ownerTransactions.tenantId, tenantId),
            eq(ownerTransactions.id, transactionId),
          ),
        )
        .returning();

      return formatOwnerTransactionRow(updated);
    });
  }
}
