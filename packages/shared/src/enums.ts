import { z } from 'zod';

export const USER_ROLES = ['owner', 'manager', 'cashier'] as const;
export type UserRole = (typeof USER_ROLES)[number];
export const userRoleSchema = z.enum(USER_ROLES);

export const PLAN_TIERS = ['free', 'starter', 'pro'] as const;
export type PlanTier = (typeof PLAN_TIERS)[number];
export const planTierSchema = z.enum(PLAN_TIERS);

export const PLAN_STATUSES = ['trial', 'active', 'suspended'] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];
export const planStatusSchema = z.enum(PLAN_STATUSES);

export const SAFE_TYPES = ['cash', 'wallet', 'card'] as const;
export type SafeType = (typeof SAFE_TYPES)[number];
export const safeTypeSchema = z.enum(SAFE_TYPES);

export const BUSINESS_PRESETS = [
  'general_retail',
  'electrical_hardware',
  'mini_market',
  'clothing_footwear',
  'wholesale_distribution',
] as const;
export type BusinessPreset = (typeof BUSINESS_PRESETS)[number];
export const businessPresetSchema = z.enum(BUSINESS_PRESETS);

export const PRINT_FORMATS = ['a4', 'thermal_80mm'] as const;
export type PrintFormat = (typeof PRINT_FORMATS)[number];
export const printFormatSchema = z.enum(PRINT_FORMATS);

export const healthResponseSchema = z.object({
  status: z.literal('ok'),
  service: z.string(),
  db: z.enum(['connected', 'unconfigured', 'error']),
  timestamp: z.string(),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;
