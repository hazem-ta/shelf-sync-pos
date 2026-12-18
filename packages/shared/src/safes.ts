import { z } from 'zod';
import { isValidDateInput } from './date';
import { safeTypeSchema } from './enums';

const safeNonNegativeInt = z
  .number()
  .int('يجب أن يكون المبلغ رقماً صحيحاً بالقروش')
  .min(0, 'المبلغ لا يمكن أن يكون سالباً')
  .refine(Number.isSafeInteger, 'المبلغ يتجاوز الحد الآمن');

const safePositiveInt = z
  .number()
  .int('يجب أن يكون المبلغ رقماً صحيحاً بالقروش')
  .positive('المبلغ يجب أن يكون أكبر من صفر')
  .refine(Number.isSafeInteger, 'المبلغ يتجاوز الحد الآمن');

export const OWNER_TRANSACTION_TYPES = ['deposit', 'withdrawal'] as const;
export type OwnerTransactionType = (typeof OWNER_TRANSACTION_TYPES)[number];
export const ownerTransactionTypeSchema = z.enum(OWNER_TRANSACTION_TYPES);

export const DEFAULT_EXPENSE_CATEGORIES = [
  'إيجار',
  'كهرباء ومياه ومرافق',
  'رواتب وأجور',
  'نقل ومشال',
  'صيانة',
  'تغليف ومستلزمات',
  'ضيافة ونثريات',
  'أخرى',
] as const;

export const updateSafeOpeningBalancesSchema = z.object({
  openingCashBalance: safeNonNegativeInt,
  openingWalletBalance: safeNonNegativeInt,
  openingCardBalance: safeNonNegativeInt,
  cardSafeEnabled: z.boolean(),
});
export type UpdateSafeOpeningBalancesInput = z.infer<
  typeof updateSafeOpeningBalancesSchema
>;

export const createExpenseSchema = z.object({
  safeType: safeTypeSchema,
  category: z.string().trim().min(1, 'بند المصروف مطلوب').max(80),
  amount: safePositiveInt,
  date: z.string().refine(isValidDateInput, 'التاريخ غير صالح'),
  notes: z.string().trim().max(400).optional().default(''),
});
export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;

export const createOwnerTransactionSchema = z.object({
  type: ownerTransactionTypeSchema,
  safeType: safeTypeSchema,
  amount: safePositiveInt,
  date: z.string().refine(isValidDateInput, 'التاريخ غير صالح'),
  notes: z.string().trim().max(400).optional().default(''),
});
export type CreateOwnerTransactionInput = z.infer<
  typeof createOwnerTransactionSchema
>;

export const createSafeTransferSchema = z
  .object({
    fromSafeType: safeTypeSchema,
    toSafeType: safeTypeSchema,
    amount: safePositiveInt,
    date: z.string().refine(isValidDateInput, 'التاريخ غير صالح'),
    notes: z.string().trim().max(400).optional().default(''),
  })
  .refine((data) => data.fromSafeType !== data.toSafeType, {
    path: ['toSafeType'],
    message: 'يجب أن تختلف الخزنة المحوّل إليها عن الخزنة المحوّل منها',
  });
export type CreateSafeTransferInput = z.infer<typeof createSafeTransferSchema>;

export const safeBalancesSchema = z.object({
  cash: z.number().int(),
  wallet: z.number().int(),
  card: z.number().int(),
  total: z.number().int(),
});
export type SafeBalances = z.infer<typeof safeBalancesSchema>;

export const expenseResponseSchema = z.object({
  id: z.string().uuid(),
  safeType: safeTypeSchema,
  category: z.string(),
  amount: z.number().int(),
  date: z.string(),
  notes: z.string(),
  createdByUserId: z.string(),
  cancelledAt: z.string().nullable(),
  cancelReason: z.string().nullable(),
  createdAt: z.string(),
});
export type ExpenseResponse = z.infer<typeof expenseResponseSchema>;

export const safeTransferResponseSchema = z.object({
  id: z.string().uuid(),
  fromSafeType: safeTypeSchema,
  toSafeType: safeTypeSchema,
  amount: z.number().int(),
  date: z.string(),
  notes: z.string(),
  createdByUserId: z.string(),
  cancelledAt: z.string().nullable(),
  cancelReason: z.string().nullable(),
  createdAt: z.string(),
});
export type SafeTransferResponse = z.infer<typeof safeTransferResponseSchema>;

export const ownerTransactionResponseSchema = z.object({
  id: z.string().uuid(),
  type: ownerTransactionTypeSchema,
  safeType: safeTypeSchema,
  amount: z.number().int(),
  date: z.string(),
  notes: z.string(),
  createdByUserId: z.string(),
  cancelledAt: z.string().nullable(),
  cancelReason: z.string().nullable(),
  createdAt: z.string(),
});
export type OwnerTransactionResponse = z.infer<
  typeof ownerTransactionResponseSchema
>;

export const safesSummaryResponseSchema = z.object({
  balances: safeBalancesSchema,
  cardSafeEnabled: z.boolean(),
  openingBalances: z
    .object({
      cash: z.number().int(),
      wallet: z.number().int(),
      card: z.number().int(),
    })
    .nullable(),
  expenses: z.array(expenseResponseSchema),
  transfers: z.array(safeTransferResponseSchema),
  ownerTransactions: z.array(ownerTransactionResponseSchema).nullable(),
});
export type SafesSummaryResponse = z.infer<typeof safesSummaryResponseSchema>;
