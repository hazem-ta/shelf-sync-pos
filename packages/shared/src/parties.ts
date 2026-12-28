import { z } from 'zod';
import { isValidDateInput } from './date';
import { safeTypeSchema } from './enums';
import { isValidPhone } from './phone';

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

const nullablePhone = z.preprocess(
  (value) => {
    if (value === undefined || value === null) return null;
    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed === '' ? null : trimmed;
    }
    return value;
  },
  z.string().max(32).nullable(),
);

export const createPartySchema = z
  .object({
    name: z.string().trim().min(2, 'الاسم مطلوب (حرفين على الأقل)').max(140),
    phone: nullablePhone.optional().default(null),
    address: z.string().trim().max(240).optional().default(''),
    openingBalance: safeNonNegativeInt.optional().default(0),
    notes: z.string().trim().max(500).optional().default(''),
  })
  .superRefine((data, ctx) => {
    if (data.phone && !isValidPhone(data.phone)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['phone'],
        message: 'رقم الهاتف غير صالح (يجب أن يتكون من 7 إلى 15 رقماً)',
      });
    }
  });
export type CreatePartyInput = z.infer<typeof createPartySchema>;

export const updatePartySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'الاسم مطلوب (حرفين على الأقل)')
      .max(140)
      .optional(),
    phone: nullablePhone.optional(),
    address: z.string().trim().max(240).optional(),
    openingBalance: safeNonNegativeInt.optional(),
    notes: z.string().trim().max(500).optional(),
    isActive: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.phone && !isValidPhone(data.phone)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['phone'],
        message: 'رقم الهاتف غير صالح (يجب أن يتكون من 7 إلى 15 رقماً)',
      });
    }
  });
export type UpdatePartyInput = z.infer<typeof updatePartySchema>;

export const createPartyPaymentSchema = z.object({
  safeType: safeTypeSchema,
  amount: safePositiveInt,
  date: z.string().refine(isValidDateInput, 'التاريخ غير صالح'),
  notes: z.string().trim().max(400).optional().default(''),
});
export type CreatePartyPaymentInput = z.infer<typeof createPartyPaymentSchema>;

export const cancelRecordSchema = z.object({
  reason: z.string().trim().max(240).optional().default(''),
});
export type CancelRecordInput = z.infer<typeof cancelRecordSchema>;

export const partyResponseSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  phone: z.string().nullable(),
  address: z.string(),
  openingBalance: z.number().int(),
  currentBalance: z.number().int(),
  notes: z.string(),
  isActive: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type PartyResponse = z.infer<typeof partyResponseSchema>;

export const partyStatementEntrySchema = z.object({
  id: z.string(),
  type: z.enum([
    'opening_balance',
    'payment',
    'sale',
    'purchase',
    'sale_return',
    'purchase_return',
  ]),
  date: z.string(),
  createdAt: z.string(),
  description: z.string(),
  safeType: safeTypeSchema.nullable(),
  debit: z.number().int(),
  credit: z.number().int(),
  runningBalance: z.number().int(),
  cancelledAt: z.string().nullable(),
  cancelReason: z.string().nullable(),
});
export type PartyStatementEntry = z.infer<typeof partyStatementEntrySchema>;

export const partyStatementResponseSchema = z.object({
  party: partyResponseSchema,
  entries: z.array(partyStatementEntrySchema),
});
export type PartyStatementResponse = z.infer<
  typeof partyStatementResponseSchema
>;
