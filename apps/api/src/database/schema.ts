import {
  bigint,
  boolean,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

export const tenants = pgTable('tenants', {
  id: uuid('id').defaultRandom().primaryKey(),
  clerkOrgId: text('clerk_org_id').notNull().unique(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  businessPreset: text('business_preset').notNull().default('general_retail'),
  planTier: text('plan_tier').notNull().default('free'),
  planStatus: text('plan_status').notNull().default('trial'),
  trialEndsAt: timestamp('trial_ends_at', { withTimezone: true }),
  onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const tenantSettings = pgTable('tenant_settings', {
  tenantId: uuid('tenant_id')
    .primaryKey()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  shopName: text('shop_name').notNull().default(''),
  shopAddress: text('shop_address').notNull().default(''),
  shopPhone: text('shop_phone').notNull().default(''),
  timezone: text('timezone').notNull().default('Africa/Cairo'),
  currencyCode: text('currency_code').notNull().default('EGP'),
  currencyLabel: text('currency_label').notNull().default('ج.م'),
  taxEnabled: boolean('tax_enabled').notNull().default(false),
  taxRateBps: integer('tax_rate_bps').notNull().default(0),
  openingCashBalance: bigint('opening_cash_balance', { mode: 'number' })
    .notNull()
    .default(0),
  openingWalletBalance: bigint('opening_wallet_balance', { mode: 'number' })
    .notNull()
    .default(0),
  openingCardBalance: bigint('opening_card_balance', { mode: 'number' })
    .notNull()
    .default(0),
  openingStockDone: boolean('opening_stock_done').notNull().default(false),
  nextInvoiceSerial: integer('next_invoice_serial').notNull().default(1),
  printFormat: text('print_format').notNull().default('a4'),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export type Tenant = typeof tenants.$inferSelect;
export type NewTenant = typeof tenants.$inferInsert;
export type TenantSettings = typeof tenantSettings.$inferSelect;
export type NewTenantSettings = typeof tenantSettings.$inferInsert;
