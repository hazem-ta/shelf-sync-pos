import { z } from 'zod';
import { isValidTimeZone } from './date';
import {
  businessPresetSchema,
  planStatusSchema,
  planTierSchema,
  printFormatSchema,
  userRoleSchema,
} from './enums';

export const completeOnboardingSchema = z.object({
  shopName: z.string().trim().min(2, 'اسم المتجر مطلوب').max(120),
  shopAddress: z.string().trim().max(240).optional().default(''),
  shopPhone: z.string().trim().max(32).optional().default(''),
  businessPreset: businessPresetSchema.default('general_retail'),
  timezone: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .refine(isValidTimeZone, 'المنطقة الزمنية غير صالحة')
    .default('Africa/Cairo'),
  currencyCode: z.string().trim().min(3).max(8).default('EGP'),
  currencyLabel: z.string().trim().min(1).max(16).default('ج.م'),
  printFormat: printFormatSchema.default('a4'),
  taxEnabled: z.boolean().optional().default(false),
  taxRateBps: z.number().int().min(0).max(5000).optional().default(0),
});

export type CompleteOnboardingInput = z.infer<typeof completeOnboardingSchema>;

export const updateTenantSettingsSchema = completeOnboardingSchema
  .partial()
  .extend({
    logoObjectKey: z.string().trim().max(512).nullable().optional(),
    cardSafeEnabled: z.boolean().optional(),
  });
export type UpdateTenantSettingsInput = z.infer<
  typeof updateTenantSettingsSchema
>;

export const tenantContextResponseSchema = z.object({
  user: z.object({
    id: z.string(),
    role: userRoleSchema,
    permissions: z.array(z.string()),
  }),
  tenant: z.object({
    id: z.string().uuid(),
    clerkOrgId: z.string(),
    name: z.string(),
    slug: z.string(),
    businessPreset: businessPresetSchema,
    planTier: planTierSchema,
    planStatus: planStatusSchema,
    onboardingCompleted: z.boolean(),
  }),
  settings: z.object({
    shopName: z.string(),
    shopAddress: z.string(),
    shopPhone: z.string(),
    logoObjectKey: z.string().nullable(),
    logoUrl: z.string().nullable(),
    timezone: z.string(),
    currencyCode: z.string(),
    currencyLabel: z.string(),
    taxEnabled: z.boolean(),
    taxRateBps: z.number().int(),
    cardSafeEnabled: z.boolean(),
    openingCashBalance: z.number().int().min(0),
    openingWalletBalance: z.number().int().min(0),
    openingCardBalance: z.number().int().min(0),
    printFormat: printFormatSchema,
    openingStockDone: z.boolean(),
    nextInvoiceSerial: z.number().int(),
  }),
});

export type TenantContextResponse = z.infer<typeof tenantContextResponseSchema>;
