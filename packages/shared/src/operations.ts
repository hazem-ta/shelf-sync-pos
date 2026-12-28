import { z } from 'zod';
import { safeBalancesSchema } from './safes';
import {
  reconciliationSummaryResponseSchema,
  saleResponseSchema,
} from './transactions';

export const SHIFT_STATUSES = ['open', 'closed'] as const;
export type ShiftStatus = (typeof SHIFT_STATUSES)[number];
export const shiftStatusSchema = z.enum(SHIFT_STATUSES);

const safeNonNegativeInt = z
  .number()
  .int('يجب أن يكون المبلغ رقماً صحيحاً بالقروش')
  .min(0, 'المبلغ لا يمكن أن يكون سالباً')
  .refine(Number.isSafeInteger, 'المبلغ يتجاوز الحد الآمن');

export const openShiftSchema = z.object({
  openingFloat: safeNonNegativeInt.optional().default(0),
  notes: z.string().trim().max(400).optional().default(''),
});
export type OpenShiftInput = z.infer<typeof openShiftSchema>;

export const closeShiftSchema = z.object({
  countedCash: safeNonNegativeInt,
  closingNotes: z.string().trim().max(400).optional().default(''),
});
export type CloseShiftInput = z.infer<typeof closeShiftSchema>;

export const shiftResponseSchema = z.object({
  id: z.string().uuid(),
  cashierUserId: z.string(),
  status: shiftStatusSchema,
  openingFloat: z.number().int(),
  openedAt: z.string(),
  closedAt: z.string().nullable(),
  closedByUserId: z.string().nullable(),
  expectedCash: z.number().int(),
  countedCash: z.number().int().nullable(),
  varianceAmount: z.number().int().nullable(),
  salesCount: z.number().int(),
  salesTotal: z.number().int(),
  cashSalesTotal: z.number().int(),
  walletSalesTotal: z.number().int(),
  cardSalesTotal: z.number().int(),
  creditSalesTotal: z.number().int(),
  cashCustomerPaymentsTotal: z.number().int(),
  cashReturnsTotal: z.number().int(),
  cashExpensesTotal: z.number().int(),
  notes: z.string(),
  closingNotes: z.string(),
});
export type ShiftResponse = z.infer<typeof shiftResponseSchema>;

export const dashboardSummaryResponseSchema = z.object({
  todayDate: z.string(),
  todaySalesCount: z.number().int(),
  todaySalesTotal: z.number().int(),
  todayCollectedTotal: z.number().int(),
  todayCreditTotal: z.number().int(),
  lowStockCount: z.number().int(),
  totalProductsCount: z.number().int(),
  activeShift: shiftResponseSchema.nullable(),
  recentSales: z.array(saleResponseSchema),
  safeBalances: safeBalancesSchema.nullable(),
  totalCustomerReceivables: z.number().int().nullable(),
  totalSupplierPayables: z.number().int().nullable(),
  todayGrossProfit: z.number().int().nullable(),
  todayNetProfit: z.number().int().nullable(),
});
export type DashboardSummaryResponse = z.infer<
  typeof dashboardSummaryResponseSchema
>;

export const topProductReportRowSchema = z.object({
  productId: z.string().uuid(),
  productName: z.string(),
  minorUnitLabel: z.string(),
  soldBaseQty: z.number().int(),
  revenue: z.number().int(),
  grossProfit: z.number().int().nullable(),
});
export type TopProductReportRow = z.infer<typeof topProductReportRowSchema>;

export const lowStockReportRowSchema = z.object({
  productId: z.string().uuid(),
  productName: z.string(),
  minorUnitLabel: z.string(),
  stockQty: z.number().int(),
  lowStockThreshold: z.number().int(),
  unitCost: z.number().int().nullable(),
});
export type LowStockReportRow = z.infer<typeof lowStockReportRowSchema>;

export const partyBalanceRankSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  phone: z.string().nullable(),
  currentBalance: z.number().int(),
});
export type PartyBalanceRank = z.infer<typeof partyBalanceRankSchema>;

export const reportsOverviewResponseSchema = z.object({
  period: z.object({
    fromDate: z.string(),
    toDate: z.string(),
  }),
  salesSummary: z.object({
    invoicesCount: z.number().int(),
    grossSalesTotal: z.number().int(),
    discountsTotal: z.number().int(),
    taxTotal: z.number().int(),
    returnsCount: z.number().int(),
    returnsTotal: z.number().int(),
    netCollectedTotal: z.number().int(),
    creditIssuedTotal: z.number().int(),
  }),
  topProducts: z.array(topProductReportRowSchema),
  inventoryValuation: z.object({
    activeProductsCount: z.number().int(),
    totalStockUnits: z.number().int(),
    totalCostValue: z.number().int().nullable(),
    totalRetailValue: z.number().int(),
    zeroCostProductsCount: z.number().int(),
    lowStockCount: z.number().int(),
    lowStockProducts: z.array(lowStockReportRowSchema),
  }),
  partiesSummary: z.object({
    totalCustomerReceivables: z.number().int(),
    customersWithBalanceCount: z.number().int(),
    topDebtors: z.array(partyBalanceRankSchema),
    totalSupplierPayables: z.number().int(),
    suppliersWithBalanceCount: z.number().int(),
    topCreditors: z.array(partyBalanceRankSchema),
  }),
  reconciliation: reconciliationSummaryResponseSchema
    .omit({ profit: true })
    .extend({
      profit: reconciliationSummaryResponseSchema.shape.profit.nullable(),
    }),
});
export type ReportsOverviewResponse = z.infer<
  typeof reportsOverviewResponseSchema
>;
