import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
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
  logoObjectKey: text('logo_object_key'),
  timezone: text('timezone').notNull().default('Africa/Cairo'),
  currencyCode: text('currency_code').notNull().default('EGP'),
  currencyLabel: text('currency_label').notNull().default('ج.م'),
  taxEnabled: boolean('tax_enabled').notNull().default(false),
  taxRateBps: integer('tax_rate_bps').notNull().default(0),
  cardSafeEnabled: boolean('card_safe_enabled').notNull().default(false),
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

export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    method: text('method').notNull(),
    path: text('path').notNull(),
    requestHash: text('request_hash').notNull(),
    statusCode: integer('status_code').notNull(),
    responseBody: jsonb('response_body').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('idempotency_keys_tenant_key_uidx').on(
      table.tenantId,
      table.key,
    ),
  ],
);

export const categories = pgTable(
  'categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    normalizedName: text('normalized_name').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('categories_tenant_normalized_name_uidx').on(
      table.tenantId,
      table.normalizedName,
    ),
  ],
);

export const units = pgTable(
  'units',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    normalizedName: text('normalized_name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('units_tenant_normalized_name_uidx').on(
      table.tenantId,
      table.normalizedName,
    ),
  ],
);

export const products = pgTable(
  'products',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id').references(() => categories.id, {
      onDelete: 'set null',
    }),
    name: text('name').notNull(),
    normalizedName: text('normalized_name').notNull(),
    company: text('company').notNull().default(''),
    sku: text('sku'),
    barcode: text('barcode'),
    minorUnitLabel: text('minor_unit_label').notNull(),
    normalizedMinorUnit: text('normalized_minor_unit').notNull(),
    majorUnitLabel: text('major_unit_label'),
    majorFactor: integer('major_factor'),
    minorSellPrice: bigint('minor_sell_price', { mode: 'number' })
      .notNull()
      .default(0),
    majorSellPrice: bigint('major_sell_price', { mode: 'number' }),
    unitCost: bigint('unit_cost', { mode: 'number' }).notNull().default(0),
    openingStockQty: integer('opening_stock_qty').notNull().default(0),
    openingUnitCost: bigint('opening_unit_cost', { mode: 'number' })
      .notNull()
      .default(0),
    stockQty: integer('stock_qty').notNull().default(0),
    lowStockThreshold: integer('low_stock_threshold').notNull().default(0),
    imageObjectKey: text('image_object_key'),
    notes: text('notes').notNull().default(''),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('products_tenant_name_unit_uidx').on(
      table.tenantId,
      table.normalizedName,
      table.normalizedMinorUnit,
    ),
    uniqueIndex('products_tenant_barcode_uidx').on(
      table.tenantId,
      table.barcode,
    ),
    uniqueIndex('products_tenant_sku_uidx').on(table.tenantId, table.sku),
    index('products_tenant_category_idx').on(table.tenantId, table.categoryId),
    check('products_stock_non_negative', sql`${table.stockQty} >= 0`),
    check(
      'products_opening_stock_non_negative',
      sql`${table.openingStockQty} >= 0`,
    ),
    check(
      'products_prices_non_negative',
      sql`${table.minorSellPrice} >= 0 AND ${table.unitCost} >= 0 AND ${table.openingUnitCost} >= 0 AND (${table.majorSellPrice} IS NULL OR ${table.majorSellPrice} >= 0)`,
    ),
    check(
      'products_dual_unit_valid',
      sql`(${table.majorUnitLabel} IS NULL AND ${table.majorFactor} IS NULL AND ${table.majorSellPrice} IS NULL) OR (${table.majorUnitLabel} IS NOT NULL AND ${table.majorFactor} >= 2)`,
    ),
  ],
);

export const customers = pgTable(
  'customers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    normalizedName: text('normalized_name').notNull(),
    phone: text('phone'),
    address: text('address').notNull().default(''),
    openingBalance: bigint('opening_balance', { mode: 'number' })
      .notNull()
      .default(0),
    notes: text('notes').notNull().default(''),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('customers_tenant_normalized_name_uidx').on(
      table.tenantId,
      table.normalizedName,
    ),
    uniqueIndex('customers_tenant_phone_uidx').on(table.tenantId, table.phone),
    check(
      'customers_opening_balance_non_negative',
      sql`${table.openingBalance} >= 0`,
    ),
  ],
);

export const suppliers = pgTable(
  'suppliers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    normalizedName: text('normalized_name').notNull(),
    phone: text('phone'),
    address: text('address').notNull().default(''),
    openingBalance: bigint('opening_balance', { mode: 'number' })
      .notNull()
      .default(0),
    notes: text('notes').notNull().default(''),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('suppliers_tenant_normalized_name_uidx').on(
      table.tenantId,
      table.normalizedName,
    ),
    uniqueIndex('suppliers_tenant_phone_uidx').on(table.tenantId, table.phone),
    check(
      'suppliers_opening_balance_non_negative',
      sql`${table.openingBalance} >= 0`,
    ),
  ],
);

export const customerPayments = pgTable(
  'customer_payments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'restrict' }),
    safeType: text('safe_type').notNull(),
    amount: bigint('amount', { mode: 'number' }).notNull(),
    date: date('date', { mode: 'string' }).notNull(),
    notes: text('notes').notNull().default(''),
    createdByUserId: text('created_by_user_id').notNull(),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelledByUserId: text('cancelled_by_user_id'),
    cancelReason: text('cancel_reason'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('customer_payments_tenant_customer_idx').on(
      table.tenantId,
      table.customerId,
      table.date,
    ),
    check('customer_payments_amount_positive', sql`${table.amount} > 0`),
    check(
      'customer_payments_safe_type_valid',
      sql`${table.safeType} IN ('cash', 'wallet', 'card')`,
    ),
  ],
);

export const supplierPayments = pgTable(
  'supplier_payments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'restrict' }),
    safeType: text('safe_type').notNull(),
    amount: bigint('amount', { mode: 'number' }).notNull(),
    date: date('date', { mode: 'string' }).notNull(),
    notes: text('notes').notNull().default(''),
    createdByUserId: text('created_by_user_id').notNull(),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelledByUserId: text('cancelled_by_user_id'),
    cancelReason: text('cancel_reason'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('supplier_payments_tenant_supplier_idx').on(
      table.tenantId,
      table.supplierId,
      table.date,
    ),
    check('supplier_payments_amount_positive', sql`${table.amount} > 0`),
    check(
      'supplier_payments_safe_type_valid',
      sql`${table.safeType} IN ('cash', 'wallet', 'card')`,
    ),
  ],
);

export const expenses = pgTable(
  'expenses',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    safeType: text('safe_type').notNull(),
    category: text('category').notNull(),
    amount: bigint('amount', { mode: 'number' }).notNull(),
    date: date('date', { mode: 'string' }).notNull(),
    notes: text('notes').notNull().default(''),
    createdByUserId: text('created_by_user_id').notNull(),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelledByUserId: text('cancelled_by_user_id'),
    cancelReason: text('cancel_reason'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('expenses_tenant_date_idx').on(table.tenantId, table.date),
    check('expenses_amount_positive', sql`${table.amount} > 0`),
    check(
      'expenses_safe_type_valid',
      sql`${table.safeType} IN ('cash', 'wallet', 'card')`,
    ),
  ],
);

export const ownerTransactions = pgTable(
  'owner_transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    safeType: text('safe_type').notNull(),
    amount: bigint('amount', { mode: 'number' }).notNull(),
    date: date('date', { mode: 'string' }).notNull(),
    notes: text('notes').notNull().default(''),
    createdByUserId: text('created_by_user_id').notNull(),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelledByUserId: text('cancelled_by_user_id'),
    cancelReason: text('cancel_reason'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('owner_transactions_tenant_date_idx').on(table.tenantId, table.date),
    check('owner_transactions_amount_positive', sql`${table.amount} > 0`),
    check(
      'owner_transactions_type_valid',
      sql`${table.type} IN ('deposit', 'withdrawal')`,
    ),
    check(
      'owner_transactions_safe_type_valid',
      sql`${table.safeType} IN ('cash', 'wallet', 'card')`,
    ),
  ],
);

export const safeTransfers = pgTable(
  'safe_transfers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    fromSafeType: text('from_safe_type').notNull(),
    toSafeType: text('to_safe_type').notNull(),
    amount: bigint('amount', { mode: 'number' }).notNull(),
    date: date('date', { mode: 'string' }).notNull(),
    notes: text('notes').notNull().default(''),
    createdByUserId: text('created_by_user_id').notNull(),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelledByUserId: text('cancelled_by_user_id'),
    cancelReason: text('cancel_reason'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('safe_transfers_tenant_date_idx').on(table.tenantId, table.date),
    check('safe_transfers_amount_positive', sql`${table.amount} > 0`),
    check(
      'safe_transfers_distinct_safes',
      sql`${table.fromSafeType} <> ${table.toSafeType}`,
    ),
    check(
      'safe_transfers_safe_types_valid',
      sql`${table.fromSafeType} IN ('cash', 'wallet', 'card') AND ${table.toSafeType} IN ('cash', 'wallet', 'card')`,
    ),
  ],
);

export type Tenant = typeof tenants.$inferSelect;
export type NewTenant = typeof tenants.$inferInsert;
export type TenantSettings = typeof tenantSettings.$inferSelect;
export type NewTenantSettings = typeof tenantSettings.$inferInsert;
export type IdempotencyKeyRow = typeof idempotencyKeys.$inferSelect;
export type CategoryRow = typeof categories.$inferSelect;
export type UnitRow = typeof units.$inferSelect;
export type ProductRow = typeof products.$inferSelect;
export type CustomerRow = typeof customers.$inferSelect;
export type SupplierRow = typeof suppliers.$inferSelect;
export type CustomerPaymentRow = typeof customerPayments.$inferSelect;
export type SupplierPaymentRow = typeof supplierPayments.$inferSelect;
export type ExpenseRow = typeof expenses.$inferSelect;
export type OwnerTransactionRow = typeof ownerTransactions.$inferSelect;
export type SafeTransferRow = typeof safeTransfers.$inferSelect;
