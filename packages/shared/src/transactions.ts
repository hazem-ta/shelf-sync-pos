import { z } from 'zod';
import { isValidDateInput } from './date';
import { safeTypeSchema } from './enums';
import { safeBalancesSchema } from './safes';

export const UNIT_TYPES = ['minor', 'major'] as const;
export type UnitType = (typeof UNIT_TYPES)[number];
export const unitTypeSchema = z.enum(UNIT_TYPES);

export const RETURN_MODES = ['invoice', 'account'] as const;
export type ReturnMode = (typeof RETURN_MODES)[number];
export const returnModeSchema = z.enum(RETURN_MODES);

export const PAYMENT_STATUS_FILTERS = [
  'all',
  'paid',
  'partial',
  'credit',
] as const;
export type PaymentStatusFilter = (typeof PAYMENT_STATUS_FILTERS)[number];
export const paymentStatusFilterSchema = z.enum(PAYMENT_STATUS_FILTERS);

const safeNonNegativeInt = z
  .number()
  .int('يجب أن يكون المبلغ رقماً صحيحاً بالقروش')
  .min(0, 'المبلغ لا يمكن أن يكون سالباً')
  .refine(Number.isSafeInteger, 'المبلغ يتجاوز الحد الآمن');

const safePositiveWholeQty = z
  .number()
  .int('يجب أن تكون الكمية رقماً صحيحاً')
  .min(1, 'الكمية يجب أن تكون 1 على الأقل')
  .max(1_000_000_000, 'الكمية تتجاوز الحد المسموح')
  .refine(Number.isSafeInteger, 'الكمية تتجاوز الحد الآمن');

const nullableUuid = z.preprocess(
  (value) => {
    if (value === undefined || value === null) return null;
    if (typeof value === 'string' && value.trim() === '') return null;
    return value;
  },
  z.string().uuid('المعرف غير صالح').nullable(),
);

const nullableSafeType = z.preprocess(
  (value) => {
    if (value === undefined || value === null) return null;
    if (typeof value === 'string' && value.trim() === '') return null;
    return value;
  },
  safeTypeSchema.nullable(),
);

// --- Canonical Integer Math Helpers ---

function assertSafeNonNegativeInt(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a safe non-negative integer: ${value}`);
  }
  return value;
}

function divHalfUpBigInt(numerator: bigint, denominator: bigint): number {
  const rounded = (2n * numerator + denominator) / (2n * denominator);
  if (rounded > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError(`Result exceeds MAX_SAFE_INTEGER: ${rounded}`);
  }
  return Number(rounded);
}

/**
 * Computes integer tax amount in piastres using exact BigInt half-up rounding:
 * round((taxableAmount * taxRateBps) / 10000).
 */
export function computeTaxAmount(
  taxableAmount: number,
  taxRateBps: number,
): number {
  assertSafeNonNegativeInt(taxableAmount, 'taxableAmount');
  assertSafeNonNegativeInt(taxRateBps, 'taxRateBps');
  if (taxRateBps === 0 || taxableAmount === 0) {
    return 0;
  }
  const result = divHalfUpBigInt(
    BigInt(taxableAmount) * BigInt(taxRateBps),
    10_000n,
  );
  return assertSafeNonNegativeInt(result, 'taxAmount');
}

/**
 * Computes base (minor unit) cost from a unit cost and its conversion factor using exact BigInt half-up rounding.
 */
export function computeBaseUnitCost(
  unitCost: number,
  unitFactor: number,
): number {
  assertSafeNonNegativeInt(unitCost, 'unitCost');
  if (!Number.isSafeInteger(unitFactor) || unitFactor < 1) {
    throw new RangeError(
      `unitFactor must be a safe integer >= 1: ${unitFactor}`,
    );
  }
  const result = divHalfUpBigInt(BigInt(unitCost), BigInt(unitFactor));
  return assertSafeNonNegativeInt(result, 'baseUnitCost');
}

/**
 * Computes proportional integer share using exact BigInt half-up rounding:
 * whole > 0 ? round((part * total) / whole) : 0.
 */
export function computeProportionalShare(
  part: number,
  whole: number,
  total: number,
): number {
  assertSafeNonNegativeInt(part, 'part');
  assertSafeNonNegativeInt(whole, 'whole');
  assertSafeNonNegativeInt(total, 'total');
  if (whole === 0 || part === 0 || total === 0) {
    return 0;
  }
  const result = divHalfUpBigInt(BigInt(part) * BigInt(total), BigInt(whole));
  return assertSafeNonNegativeInt(result, 'proportionalShare');
}

// --- Sales Schemas ---

export const createSaleLineSchema = z.object({
  productId: z.string().uuid('معرف الصنف غير صالح'),
  unitType: unitTypeSchema.default('minor'),
  qty: safePositiveWholeQty,
  unitPrice: safeNonNegativeInt,
});
export type CreateSaleLineInput = z.infer<typeof createSaleLineSchema>;

export const createSaleSchema = z.object({
  customerId: nullableUuid.optional().default(null),
  date: z.string().refine(isValidDateInput, 'التاريخ غير صالح'),
  items: z
    .array(createSaleLineSchema)
    .min(1, 'يجب إضافة صنف واحد على الأقل')
    .max(200, 'الحد الأقصى لعدد البنود 200 بند'),
  discountAmount: safeNonNegativeInt.optional().default(0),
  paidCash: safeNonNegativeInt.optional().default(0),
  paidWallet: safeNonNegativeInt.optional().default(0),
  paidCard: safeNonNegativeInt.optional().default(0),
  notes: z.string().trim().max(500).optional().default(''),
});
export type CreateSaleInput = z.infer<typeof createSaleSchema>;

// --- Purchases Schemas ---

export const createPurchaseLineSchema = z.object({
  productId: z.string().uuid('معرف الصنف غير صالح'),
  unitType: unitTypeSchema.default('minor'),
  qty: safePositiveWholeQty,
  unitCost: safeNonNegativeInt,
});
export type CreatePurchaseLineInput = z.infer<typeof createPurchaseLineSchema>;

export const createPurchaseSchema = z.object({
  supplierId: z.string().uuid('يرجى اختيار المورد'),
  supplierInvoiceRef: z.string().trim().max(80).optional().default(''),
  date: z.string().refine(isValidDateInput, 'التاريخ غير صالح'),
  items: z
    .array(createPurchaseLineSchema)
    .min(1, 'يجب إضافة صنف واحد على الأقل')
    .max(200, 'الحد الأقصى لعدد البنود 200 بند'),
  discountAmount: safeNonNegativeInt.optional().default(0),
  paidCash: safeNonNegativeInt.optional().default(0),
  paidWallet: safeNonNegativeInt.optional().default(0),
  paidCard: safeNonNegativeInt.optional().default(0),
  notes: z.string().trim().max(500).optional().default(''),
});
export type CreatePurchaseInput = z.infer<typeof createPurchaseSchema>;

// --- Sale Returns Schemas ---

const invoiceSaleReturnItemSchema = z.object({
  saleItemId: z.string().uuid('معرف بند البيع غير صالح'),
  qty: safePositiveWholeQty,
});

const accountSaleReturnItemSchema = z.object({
  productId: z.string().uuid('معرف الصنف غير صالح'),
  unitType: unitTypeSchema.default('minor'),
  qty: safePositiveWholeQty,
  unitPrice: safeNonNegativeInt,
});

export const createSaleReturnInvoiceSchema = z.object({
  mode: z.literal('invoice'),
  saleId: z.string().uuid('معرف فاتورة البيع غير صالح'),
  date: z.string().refine(isValidDateInput, 'التاريخ غير صالح'),
  items: z
    .array(invoiceSaleReturnItemSchema)
    .min(1, 'يجب تحديد صنف واحد على الأقل للمرتجع')
    .max(200),
  refundSafeType: nullableSafeType.optional().default(null),
  notes: z.string().trim().max(500).optional().default(''),
});

export const createSaleReturnAccountSchema = z.object({
  mode: z.literal('account'),
  customerId: z.string().uuid('يرجى اختيار العميل'),
  date: z.string().refine(isValidDateInput, 'التاريخ غير صالح'),
  items: z
    .array(accountSaleReturnItemSchema)
    .min(1, 'يجب تحديد صنف واحد على الأقل للمرتجع')
    .max(200),
  refundSafeType: nullableSafeType.optional().default(null),
  notes: z.string().trim().max(500).optional().default(''),
});

export const createSaleReturnSchema = z.discriminatedUnion('mode', [
  createSaleReturnInvoiceSchema,
  createSaleReturnAccountSchema,
]);
export type CreateSaleReturnInput = z.infer<typeof createSaleReturnSchema>;

// --- Purchase Returns Schemas ---

const invoicePurchaseReturnItemSchema = z.object({
  purchaseItemId: z.string().uuid('معرف بند المشتريات غير صالح'),
  qty: safePositiveWholeQty,
});

const accountPurchaseReturnItemSchema = z.object({
  productId: z.string().uuid('معرف الصنف غير صالح'),
  unitType: unitTypeSchema.default('minor'),
  qty: safePositiveWholeQty,
  unitCost: safeNonNegativeInt,
});

export const createPurchaseReturnInvoiceSchema = z.object({
  mode: z.literal('invoice'),
  purchaseId: z.string().uuid('معرف فاتورة المشتريات غير صالح'),
  date: z.string().refine(isValidDateInput, 'التاريخ غير صالح'),
  items: z
    .array(invoicePurchaseReturnItemSchema)
    .min(1, 'يجب تحديد صنف واحد على الأقل للمرتجع')
    .max(200),
  refundSafeType: nullableSafeType.optional().default(null),
  notes: z.string().trim().max(500).optional().default(''),
});

export const createPurchaseReturnAccountSchema = z.object({
  mode: z.literal('account'),
  supplierId: z.string().uuid('يرجى اختيار المورد'),
  date: z.string().refine(isValidDateInput, 'التاريخ غير صالح'),
  items: z
    .array(accountPurchaseReturnItemSchema)
    .min(1, 'يجب تحديد صنف واحد على الأقل للمرتجع')
    .max(200),
  refundSafeType: nullableSafeType.optional().default(null),
  notes: z.string().trim().max(500).optional().default(''),
});

export const createPurchaseReturnSchema = z.discriminatedUnion('mode', [
  createPurchaseReturnInvoiceSchema,
  createPurchaseReturnAccountSchema,
]);
export type CreatePurchaseReturnInput = z.infer<
  typeof createPurchaseReturnSchema
>;

// --- Email Notification Schemas ---

export const sendInvoiceEmailSchema = z.object({
  to: z.string().trim().email('البريد الإلكتروني غير صالح'),
});
export type SendInvoiceEmailInput = z.infer<typeof sendInvoiceEmailSchema>;

export const sendLowStockAlertSchema = z.object({
  to: z.string().trim().email('البريد الإلكتروني غير صالح'),
});
export type SendLowStockAlertInput = z.infer<typeof sendLowStockAlertSchema>;

// --- Response Schemas & Types ---

export const saleItemResponseSchema = z.object({
  id: z.string().uuid(),
  saleId: z.string().uuid(),
  productId: z.string().uuid(),
  productNameSnapshot: z.string(),
  productCompanySnapshot: z.string(),
  unitType: unitTypeSchema,
  unitLabelSnapshot: z.string(),
  unitFactor: z.number().int(),
  qty: z.number().int(),
  baseQty: z.number().int(),
  unitPrice: z.number().int(),
  lineTotal: z.number().int(),
  unitCostSnapshot: z.number().int().nullable(),
  returnedQty: z.number().int(),
  remainingReturnableQty: z.number().int(),
});
export type SaleItemResponse = z.infer<typeof saleItemResponseSchema>;

export const saleReturnItemResponseSchema = z.object({
  id: z.string().uuid(),
  saleReturnId: z.string().uuid(),
  saleItemId: z.string().uuid().nullable(),
  productId: z.string().uuid(),
  productNameSnapshot: z.string(),
  unitType: unitTypeSchema,
  unitLabelSnapshot: z.string(),
  unitFactor: z.number().int(),
  qty: z.number().int(),
  baseQty: z.number().int(),
  unitPrice: z.number().int(),
  lineTotal: z.number().int(),
  unitCostSnapshot: z.number().int().nullable(),
});
export type SaleReturnItemResponse = z.infer<
  typeof saleReturnItemResponseSchema
>;

export const saleReturnResponseSchema = z.object({
  id: z.string().uuid(),
  returnNo: z.string(),
  mode: returnModeSchema,
  saleId: z.string().uuid().nullable(),
  saleInvoiceNo: z.string().nullable(),
  customerId: z.string().uuid().nullable(),
  customerNameSnapshot: z.string(),
  date: z.string(),
  itemsSubtotal: z.number().int(),
  discountShare: z.number().int(),
  netSubtotal: z.number().int(),
  taxShare: z.number().int(),
  totalRefund: z.number().int(),
  creditApplied: z.number().int(),
  cashRefund: z.number().int(),
  refundSafeType: safeTypeSchema.nullable(),
  notes: z.string(),
  createdByUserId: z.string(),
  cancelledAt: z.string().nullable(),
  cancelReason: z.string().nullable(),
  createdAt: z.string(),
  items: z.array(saleReturnItemResponseSchema).optional(),
});
export type SaleReturnResponse = z.infer<typeof saleReturnResponseSchema>;

export const saleResponseSchema = z.object({
  id: z.string().uuid(),
  invoiceNo: z.string(),
  customerId: z.string().uuid().nullable(),
  customerNameSnapshot: z.string(),
  date: z.string(),
  subtotal: z.number().int(),
  discountAmount: z.number().int(),
  taxRateBps: z.number().int(),
  taxAmount: z.number().int(),
  total: z.number().int(),
  paidCash: z.number().int(),
  paidWallet: z.number().int(),
  paidCard: z.number().int(),
  paidTotal: z.number().int(),
  remainingAmount: z.number().int(),
  notes: z.string(),
  createdByUserId: z.string(),
  cancelledAt: z.string().nullable(),
  cancelReason: z.string().nullable(),
  createdAt: z.string(),
});
export type SaleResponse = z.infer<typeof saleResponseSchema>;

export const saleDetailResponseSchema = saleResponseSchema.extend({
  items: z.array(saleItemResponseSchema),
  returns: z.array(saleReturnResponseSchema),
});
export type SaleDetailResponse = z.infer<typeof saleDetailResponseSchema>;

export const purchaseItemResponseSchema = z.object({
  id: z.string().uuid(),
  purchaseId: z.string().uuid(),
  productId: z.string().uuid(),
  productNameSnapshot: z.string(),
  productCompanySnapshot: z.string(),
  unitType: unitTypeSchema,
  unitLabelSnapshot: z.string(),
  unitFactor: z.number().int(),
  qty: z.number().int(),
  baseQty: z.number().int(),
  unitCost: z.number().int(),
  baseUnitCost: z.number().int(),
  lineTotal: z.number().int(),
  returnedQty: z.number().int(),
  remainingReturnableQty: z.number().int(),
});
export type PurchaseItemResponse = z.infer<typeof purchaseItemResponseSchema>;

export const purchaseReturnItemResponseSchema = z.object({
  id: z.string().uuid(),
  purchaseReturnId: z.string().uuid(),
  purchaseItemId: z.string().uuid().nullable(),
  productId: z.string().uuid(),
  productNameSnapshot: z.string(),
  unitType: unitTypeSchema,
  unitLabelSnapshot: z.string(),
  unitFactor: z.number().int(),
  qty: z.number().int(),
  baseQty: z.number().int(),
  unitCost: z.number().int(),
  lineTotal: z.number().int(),
});
export type PurchaseReturnItemResponse = z.infer<
  typeof purchaseReturnItemResponseSchema
>;

export const purchaseReturnResponseSchema = z.object({
  id: z.string().uuid(),
  returnNo: z.string(),
  mode: returnModeSchema,
  purchaseId: z.string().uuid().nullable(),
  purchaseNo: z.string().nullable(),
  supplierId: z.string().uuid(),
  supplierNameSnapshot: z.string(),
  date: z.string(),
  itemsSubtotal: z.number().int(),
  discountShare: z.number().int(),
  totalRefund: z.number().int(),
  creditApplied: z.number().int(),
  cashRefund: z.number().int(),
  refundSafeType: safeTypeSchema.nullable(),
  notes: z.string(),
  createdByUserId: z.string(),
  cancelledAt: z.string().nullable(),
  cancelReason: z.string().nullable(),
  createdAt: z.string(),
  items: z.array(purchaseReturnItemResponseSchema).optional(),
});
export type PurchaseReturnResponse = z.infer<
  typeof purchaseReturnResponseSchema
>;

export const purchaseResponseSchema = z.object({
  id: z.string().uuid(),
  purchaseNo: z.string(),
  supplierInvoiceRef: z.string(),
  supplierId: z.string().uuid(),
  supplierNameSnapshot: z.string(),
  date: z.string(),
  subtotal: z.number().int(),
  discountAmount: z.number().int(),
  total: z.number().int(),
  paidCash: z.number().int(),
  paidWallet: z.number().int(),
  paidCard: z.number().int(),
  paidTotal: z.number().int(),
  remainingAmount: z.number().int(),
  notes: z.string(),
  createdByUserId: z.string(),
  cancelledAt: z.string().nullable(),
  cancelReason: z.string().nullable(),
  createdAt: z.string(),
});
export type PurchaseResponse = z.infer<typeof purchaseResponseSchema>;

export const purchaseDetailResponseSchema = purchaseResponseSchema.extend({
  items: z.array(purchaseItemResponseSchema),
  returns: z.array(purchaseReturnResponseSchema),
});
export type PurchaseDetailResponse = z.infer<
  typeof purchaseDetailResponseSchema
>;

export const inventoryMismatchSchema = z.object({
  productId: z.string().uuid(),
  productName: z.string(),
  storedStockQty: z.number().int(),
  derivedStockQty: z.number().int(),
});
export type InventoryMismatch = z.infer<typeof inventoryMismatchSchema>;

export const reconciliationSummaryResponseSchema = z.object({
  safeBalances: safeBalancesSchema,
  totalCustomerReceivables: z.number().int(),
  totalSupplierPayables: z.number().int(),
  inventoryMismatches: z.array(inventoryMismatchSchema),
  period: z.object({
    fromDate: z.string().nullable(),
    toDate: z.string().nullable(),
  }),
  profit: z.object({
    netSalesRevenue: z.number().int(),
    taxCollected: z.number().int(),
    cogs: z.number().int(),
    grossProfit: z.number().int(),
    operatingExpenses: z.number().int(),
    netProfit: z.number().int(),
  }),
});
export type ReconciliationSummaryResponse = z.infer<
  typeof reconciliationSummaryResponseSchema
>;

export const emailDispatchResponseSchema = z.object({
  sent: z.boolean(),
  messageId: z.string().nullable(),
  reason: z.string().optional(),
});
export type EmailDispatchResponse = z.infer<typeof emailDispatchResponseSchema>;
