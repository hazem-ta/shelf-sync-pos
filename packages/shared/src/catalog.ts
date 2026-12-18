import { z } from 'zod';
import { normalizeName } from './names';

const safeNonNegativeInt = z
  .number()
  .int('يجب أن يكون رقماً صحيحاً')
  .min(0, 'القيمة لا يمكن أن تكون سالبة')
  .refine(Number.isSafeInteger, 'الرقم يتجاوز الحد الآمن');

const nullableTrimmed = (max: number) =>
  z.preprocess(
    (value) => {
      if (value === undefined || value === null) return null;
      if (typeof value === 'string') {
        const trimmed = value.trim();
        return trimmed === '' ? null : trimmed;
      }
      return value;
    },
    z.string().max(max).nullable(),
  );

export const categorySchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  sortOrder: z.number().int(),
  isActive: z.boolean(),
  createdAt: z.string(),
});
export type CategoryResponse = z.infer<typeof categorySchema>;

export const createCategorySchema = z.object({
  name: z.string().trim().min(1, 'اسم الفئة مطلوب').max(80),
  sortOrder: z.number().int().min(0).max(10000).optional().default(0),
});
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

export const updateCategorySchema = z.object({
  name: z.string().trim().min(1, 'اسم الفئة مطلوب').max(80).optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
  isActive: z.boolean().optional(),
});
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;

export const unitSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  createdAt: z.string(),
});
export type UnitResponse = z.infer<typeof unitSchema>;

export const createUnitSchema = z.object({
  name: z.string().trim().min(1, 'اسم الوحدة مطلوب').max(40),
});
export type CreateUnitInput = z.infer<typeof createUnitSchema>;

const productFieldsSchema = z.object({
  name: z.string().trim().min(2, 'اسم الصنف مطلوب').max(160),
  categoryId: z.string().uuid().nullable().optional().default(null),
  company: z.string().trim().max(120).optional().default(''),
  sku: nullableTrimmed(64).optional().default(null),
  barcode: nullableTrimmed(64).optional().default(null),
  minorUnitLabel: z.string().trim().min(1, 'الوحدة الصغرى مطلوبة').max(40),
  majorUnitLabel: nullableTrimmed(40).optional().default(null),
  majorFactor: z
    .number()
    .int('معامل التحويل يجب أن يكون رقماً صحيحاً')
    .min(2, 'معامل الوحدة الكبرى يجب أن يكون 2 على الأقل')
    .max(100000)
    .nullable()
    .optional()
    .default(null),
  minorSellPrice: safeNonNegativeInt,
  majorSellPrice: safeNonNegativeInt.nullable().optional().default(null),
  unitCost: safeNonNegativeInt.optional().default(0),
  lowStockThreshold: z
    .number()
    .int('حد النواقص يجب أن يكون رقماً صحيحاً')
    .min(0)
    .max(1_000_000_000)
    .optional()
    .default(0),
  imageObjectKey: nullableTrimmed(512).optional().default(null),
  notes: z.string().trim().max(500).optional().default(''),
});

function validateDualUnit(
  data: {
    minorUnitLabel?: string;
    majorUnitLabel?: string | null;
    majorFactor?: number | null;
    majorSellPrice?: number | null;
  },
  ctx: z.RefinementCtx,
): void {
  const hasMajorLabel =
    typeof data.majorUnitLabel === 'string' && data.majorUnitLabel.length > 0;

  if (hasMajorLabel) {
    if (data.majorFactor === null || data.majorFactor === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['majorFactor'],
        message: 'معامل التحويل للوحدة الكبرى مطلوب (2 على الأقل)',
      });
    }
    if (
      data.minorUnitLabel &&
      data.majorUnitLabel &&
      normalizeName(data.majorUnitLabel) === normalizeName(data.minorUnitLabel)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['majorUnitLabel'],
        message: 'يجب أن تختلف الوحدة الكبرى عن الوحدة الصغرى',
      });
    }
  } else {
    if (data.majorFactor !== null && data.majorFactor !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['majorFactor'],
        message: 'لا يمكن تحديد معامل التحويل بدون اسم الوحدة الكبرى',
      });
    }
    if (data.majorSellPrice !== null && data.majorSellPrice !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['majorSellPrice'],
        message: 'لا يمكن تحديد سعر الوحدة الكبرى بدون اسم الوحدة الكبرى',
      });
    }
  }
}

export const createProductSchema =
  productFieldsSchema.superRefine(validateDualUnit);
export type CreateProductInput = z.infer<typeof createProductSchema>;

export const updateProductSchema = productFieldsSchema
  .partial()
  .extend({
    isActive: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    const unitFieldsProvided =
      data.majorUnitLabel !== undefined ||
      data.majorFactor !== undefined ||
      data.majorSellPrice !== undefined;
    if (unitFieldsProvided) {
      validateDualUnit(data, ctx);
    }
  });
export type UpdateProductInput = z.infer<typeof updateProductSchema>;

export const openingStockItemSchema = z.object({
  productId: z.string().uuid('معرف الصنف غير صالح'),
  baseQty: z
    .number()
    .int('الكمية الافتتاحية يجب أن تكون عدداً صحيحاً')
    .min(0, 'الكمية لا يمكن أن تكون سالبة')
    .refine(Number.isSafeInteger, 'الكمية تتجاوز الحد الآمن'),
  unitCost: safeNonNegativeInt,
});
export type OpeningStockItemInput = z.infer<typeof openingStockItemSchema>;

export const submitOpeningStockSchema = z.object({
  items: z
    .array(openingStockItemSchema)
    .min(1, 'أضف صنفاً واحداً على الأقل لاعتماد الرصيد الافتتاحي'),
});
export type SubmitOpeningStockInput = z.infer<typeof submitOpeningStockSchema>;

export const productResponseSchema = z.object({
  id: z.string().uuid(),
  categoryId: z.string().uuid().nullable(),
  categoryName: z.string().nullable(),
  name: z.string(),
  company: z.string(),
  sku: z.string().nullable(),
  barcode: z.string().nullable(),
  minorUnitLabel: z.string(),
  majorUnitLabel: z.string().nullable(),
  majorFactor: z.number().int().nullable(),
  minorSellPrice: z.number().int(),
  majorSellPrice: z.number().int().nullable(),
  unitCost: z.number().int().nullable(),
  openingStockQty: z.number().int(),
  openingUnitCost: z.number().int().nullable(),
  stockQty: z.number().int(),
  lowStockThreshold: z.number().int(),
  isLowStock: z.boolean(),
  imageObjectKey: z.string().nullable(),
  imageUrl: z.string().nullable(),
  notes: z.string(),
  isActive: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ProductResponse = z.infer<typeof productResponseSchema>;
