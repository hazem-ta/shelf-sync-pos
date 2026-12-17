import {
  bigint,
  boolean,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const tenants = pgTable('tenants', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  businessPreset: text('business_preset').notNull().default('general_retail'),
  planTier: text('plan_tier').notNull().default('free'),
  planStatus: text('plan_status').notNull().default('trial'),
  trialEndsAt: timestamp('trial_ends_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').unique(),
  phone: text('phone').unique(),
  fullName: text('full_name').notNull(),
  passwordHash: text('password_hash').notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const tenantMemberships = pgTable(
  'tenant_memberships',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('cashier'),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('tenant_memberships_tenant_user_idx').on(table.tenantId, table.userId),
  ],
);

export const refreshTokens = pgTable('refresh_tokens', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const tenantSettings = pgTable('tenant_settings', {
  tenantId: uuid('tenant_id')
    .primaryKey()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  shopName: text('shop_name').notNull().default(''),
  shopAddress: text('shop_address').notNull().default(''),
  shopPhone: text('shop_phone').notNull().default(''),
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
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});
