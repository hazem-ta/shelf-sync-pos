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
  nextPurchaseSerial: integer('next_purchase_serial').notNull().default(1),
  nextSaleReturnSerial: integer('next_sale_return_serial').notNull().default(1),
  nextPurchaseReturnSerial: integer('next_purchase_return_serial')
    .notNull()
    .default(1),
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
    index('idempotency_keys_created_at_idx').on(table.createdAt),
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
    index('products_tenant_active_name_idx')
      .on(table.tenantId, table.name)
      .where(sql`${table.isActive} = true`),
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
    index('customer_payments_tenant_cashier_created_idx')
      .on(table.tenantId, table.createdByUserId, table.createdAt)
      .where(sql`${table.cancelledAt} IS NULL`),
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
    index('expenses_tenant_cashier_created_idx')
      .on(table.tenantId, table.createdByUserId, table.createdAt)
      .where(sql`${table.cancelledAt} IS NULL`),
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

export const sales = pgTable(
  'sales',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    invoiceNo: text('invoice_no').notNull(),
    customerId: uuid('customer_id').references(() => customers.id, {
      onDelete: 'restrict',
    }),
    customerNameSnapshot: text('customer_name_snapshot').notNull().default(''),
    date: date('date', { mode: 'string' }).notNull(),
    subtotal: bigint('subtotal', { mode: 'number' }).notNull(),
    discountAmount: bigint('discount_amount', { mode: 'number' })
      .notNull()
      .default(0),
    taxRateBps: integer('tax_rate_bps').notNull().default(0),
    taxAmount: bigint('tax_amount', { mode: 'number' }).notNull().default(0),
    total: bigint('total', { mode: 'number' }).notNull(),
    paidCash: bigint('paid_cash', { mode: 'number' }).notNull().default(0),
    paidWallet: bigint('paid_wallet', { mode: 'number' }).notNull().default(0),
    paidCard: bigint('paid_card', { mode: 'number' }).notNull().default(0),
    paidTotal: bigint('paid_total', { mode: 'number' }).notNull().default(0),
    remainingAmount: bigint('remaining_amount', { mode: 'number' })
      .notNull()
      .default(0),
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
    uniqueIndex('sales_tenant_invoice_no_uidx').on(
      table.tenantId,
      table.invoiceNo,
    ),
    index('sales_tenant_date_idx').on(table.tenantId, table.date),
    index('sales_tenant_active_date_created_idx')
      .on(table.tenantId, table.date, table.createdAt)
      .where(sql`${table.cancelledAt} IS NULL`),
    index('sales_tenant_cashier_created_idx')
      .on(table.tenantId, table.createdByUserId, table.createdAt)
      .where(sql`${table.cancelledAt} IS NULL`),
    index('sales_tenant_customer_date_idx').on(
      table.tenantId,
      table.customerId,
      table.date,
    ),
    check('sales_subtotal_positive', sql`${table.subtotal} > 0`),
    check(
      'sales_discount_valid',
      sql`${table.discountAmount} >= 0 AND ${table.discountAmount} <= ${table.subtotal}`,
    ),
    check(
      'sales_tax_rate_valid',
      sql`${table.taxRateBps} >= 0 AND ${table.taxRateBps} <= 5000`,
    ),
    check('sales_tax_amount_non_negative', sql`${table.taxAmount} >= 0`),
    check(
      'sales_total_consistent',
      sql`${table.total} = ${table.subtotal} - ${table.discountAmount} + ${table.taxAmount}`,
    ),
    check(
      'sales_paid_non_negative',
      sql`${table.paidCash} >= 0 AND ${table.paidWallet} >= 0 AND ${table.paidCard} >= 0`,
    ),
    check(
      'sales_paid_total_consistent',
      sql`${table.paidTotal} = ${table.paidCash} + ${table.paidWallet} + ${table.paidCard}`,
    ),
    check('sales_paid_total_lte_total', sql`${table.paidTotal} <= ${table.total}`),
    check(
      'sales_remaining_consistent',
      sql`${table.remainingAmount} = ${table.total} - ${table.paidTotal}`,
    ),
    check(
      'sales_credit_requires_customer',
      sql`${table.remainingAmount} = 0 OR ${table.customerId} IS NOT NULL`,
    ),
  ],
);

export const saleItems = pgTable(
  'sale_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    saleId: uuid('sale_id')
      .notNull()
      .references(() => sales.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    productNameSnapshot: text('product_name_snapshot').notNull(),
    productCompanySnapshot: text('product_company_snapshot')
      .notNull()
      .default(''),
    unitType: text('unit_type').notNull(),
    unitLabelSnapshot: text('unit_label_snapshot').notNull(),
    unitFactor: integer('unit_factor').notNull(),
    qty: integer('qty').notNull(),
    baseQty: integer('base_qty').notNull(),
    unitPrice: bigint('unit_price', { mode: 'number' }).notNull(),
    lineTotal: bigint('line_total', { mode: 'number' }).notNull(),
    unitCostSnapshot: bigint('unit_cost_snapshot', { mode: 'number' })
      .notNull()
      .default(0),
  },
  (table) => [
    index('sale_items_tenant_sale_idx').on(table.tenantId, table.saleId),
    index('sale_items_tenant_product_idx').on(table.tenantId, table.productId),
    check('sale_items_unit_type_valid', sql`${table.unitType} IN ('minor', 'major')`),
    check('sale_items_unit_factor_positive', sql`${table.unitFactor} >= 1`),
    check('sale_items_qty_positive', sql`${table.qty} >= 1`),
    check(
      'sale_items_base_qty_consistent',
      sql`${table.baseQty} = ${table.qty} * ${table.unitFactor}`,
    ),
    check('sale_items_unit_price_non_negative', sql`${table.unitPrice} >= 0`),
    check(
      'sale_items_line_total_consistent',
      sql`${table.lineTotal} = ${table.qty} * ${table.unitPrice}`,
    ),
    check(
      'sale_items_unit_cost_non_negative',
      sql`${table.unitCostSnapshot} >= 0`,
    ),
  ],
);

export const purchases = pgTable(
  'purchases',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    purchaseNo: text('purchase_no').notNull(),
    supplierInvoiceRef: text('supplier_invoice_ref').notNull().default(''),
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'restrict' }),
    supplierNameSnapshot: text('supplier_name_snapshot').notNull(),
    date: date('date', { mode: 'string' }).notNull(),
    subtotal: bigint('subtotal', { mode: 'number' }).notNull(),
    discountAmount: bigint('discount_amount', { mode: 'number' })
      .notNull()
      .default(0),
    total: bigint('total', { mode: 'number' }).notNull(),
    paidCash: bigint('paid_cash', { mode: 'number' }).notNull().default(0),
    paidWallet: bigint('paid_wallet', { mode: 'number' }).notNull().default(0),
    paidCard: bigint('paid_card', { mode: 'number' }).notNull().default(0),
    paidTotal: bigint('paid_total', { mode: 'number' }).notNull().default(0),
    remainingAmount: bigint('remaining_amount', { mode: 'number' })
      .notNull()
      .default(0),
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
    uniqueIndex('purchases_tenant_purchase_no_uidx').on(
      table.tenantId,
      table.purchaseNo,
    ),
    index('purchases_tenant_date_idx').on(table.tenantId, table.date),
    index('purchases_tenant_active_date_created_idx')
      .on(table.tenantId, table.date, table.createdAt)
      .where(sql`${table.cancelledAt} IS NULL`),
    index('purchases_tenant_supplier_date_idx').on(
      table.tenantId,
      table.supplierId,
      table.date,
    ),
    check('purchases_subtotal_positive', sql`${table.subtotal} > 0`),
    check(
      'purchases_discount_valid',
      sql`${table.discountAmount} >= 0 AND ${table.discountAmount} <= ${table.subtotal}`,
    ),
    check(
      'purchases_total_consistent',
      sql`${table.total} = ${table.subtotal} - ${table.discountAmount}`,
    ),
    check(
      'purchases_paid_non_negative',
      sql`${table.paidCash} >= 0 AND ${table.paidWallet} >= 0 AND ${table.paidCard} >= 0`,
    ),
    check(
      'purchases_paid_total_consistent',
      sql`${table.paidTotal} = ${table.paidCash} + ${table.paidWallet} + ${table.paidCard}`,
    ),
    check(
      'purchases_paid_total_lte_total',
      sql`${table.paidTotal} <= ${table.total}`,
    ),
    check(
      'purchases_remaining_consistent',
      sql`${table.remainingAmount} = ${table.total} - ${table.paidTotal}`,
    ),
  ],
);

export const purchaseItems = pgTable(
  'purchase_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    purchaseId: uuid('purchase_id')
      .notNull()
      .references(() => purchases.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    productNameSnapshot: text('product_name_snapshot').notNull(),
    productCompanySnapshot: text('product_company_snapshot')
      .notNull()
      .default(''),
    unitType: text('unit_type').notNull(),
    unitLabelSnapshot: text('unit_label_snapshot').notNull(),
    unitFactor: integer('unit_factor').notNull(),
    qty: integer('qty').notNull(),
    baseQty: integer('base_qty').notNull(),
    unitCost: bigint('unit_cost', { mode: 'number' }).notNull(),
    baseUnitCost: bigint('base_unit_cost', { mode: 'number' }).notNull(),
    lineTotal: bigint('line_total', { mode: 'number' }).notNull(),
  },
  (table) => [
    index('purchase_items_tenant_purchase_idx').on(
      table.tenantId,
      table.purchaseId,
    ),
    index('purchase_items_tenant_product_idx').on(
      table.tenantId,
      table.productId,
    ),
    check(
      'purchase_items_unit_type_valid',
      sql`${table.unitType} IN ('minor', 'major')`,
    ),
    check('purchase_items_unit_factor_positive', sql`${table.unitFactor} >= 1`),
    check('purchase_items_qty_positive', sql`${table.qty} >= 1`),
    check(
      'purchase_items_base_qty_consistent',
      sql`${table.baseQty} = ${table.qty} * ${table.unitFactor}`,
    ),
    check('purchase_items_unit_cost_non_negative', sql`${table.unitCost} >= 0`),
    check(
      'purchase_items_base_unit_cost_non_negative',
      sql`${table.baseUnitCost} >= 0`,
    ),
    check(
      'purchase_items_line_total_consistent',
      sql`${table.lineTotal} = ${table.qty} * ${table.unitCost}`,
    ),
  ],
);

export const saleReturns = pgTable(
  'sale_returns',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    returnNo: text('return_no').notNull(),
    mode: text('mode').notNull(),
    saleId: uuid('sale_id').references(() => sales.id, {
      onDelete: 'restrict',
    }),
    customerId: uuid('customer_id').references(() => customers.id, {
      onDelete: 'restrict',
    }),
    customerNameSnapshot: text('customer_name_snapshot').notNull().default(''),
    date: date('date', { mode: 'string' }).notNull(),
    itemsSubtotal: bigint('items_subtotal', { mode: 'number' }).notNull(),
    discountShare: bigint('discount_share', { mode: 'number' })
      .notNull()
      .default(0),
    netSubtotal: bigint('net_subtotal', { mode: 'number' }).notNull(),
    taxShare: bigint('tax_share', { mode: 'number' }).notNull().default(0),
    totalRefund: bigint('total_refund', { mode: 'number' }).notNull(),
    creditApplied: bigint('credit_applied', { mode: 'number' })
      .notNull()
      .default(0),
    cashRefund: bigint('cash_refund', { mode: 'number' }).notNull().default(0),
    refundSafeType: text('refund_safe_type'),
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
    uniqueIndex('sale_returns_tenant_return_no_uidx').on(
      table.tenantId,
      table.returnNo,
    ),
    index('sale_returns_tenant_date_idx').on(table.tenantId, table.date),
    index('sale_returns_tenant_cashier_created_idx')
      .on(table.tenantId, table.createdByUserId, table.createdAt)
      .where(sql`${table.cancelledAt} IS NULL`),
    index('sale_returns_tenant_sale_idx').on(table.tenantId, table.saleId),
    index('sale_returns_tenant_customer_idx').on(
      table.tenantId,
      table.customerId,
    ),
    check('sale_returns_mode_valid', sql`${table.mode} IN ('invoice', 'account')`),
    check(
      'sale_returns_mode_refs_valid',
      sql`(${table.mode} = 'invoice' AND ${table.saleId} IS NOT NULL) OR (${table.mode} = 'account' AND ${table.saleId} IS NULL AND ${table.customerId} IS NOT NULL)`,
    ),
    check('sale_returns_items_subtotal_positive', sql`${table.itemsSubtotal} > 0`),
    check(
      'sale_returns_discount_share_valid',
      sql`${table.discountShare} >= 0 AND ${table.discountShare} <= ${table.itemsSubtotal}`,
    ),
    check(
      'sale_returns_net_subtotal_consistent',
      sql`${table.netSubtotal} = ${table.itemsSubtotal} - ${table.discountShare}`,
    ),
    check('sale_returns_tax_share_non_negative', sql`${table.taxShare} >= 0`),
    check(
      'sale_returns_total_refund_consistent',
      sql`${table.totalRefund} = ${table.netSubtotal} + ${table.taxShare}`,
    ),
    check('sale_returns_total_refund_positive', sql`${table.totalRefund} > 0`),
    check(
      'sale_returns_settlement_non_negative',
      sql`${table.creditApplied} >= 0 AND ${table.cashRefund} >= 0`,
    ),
    check(
      'sale_returns_settlement_consistent',
      sql`${table.creditApplied} + ${table.cashRefund} = ${table.totalRefund}`,
    ),
    check(
      'sale_returns_safe_type_valid',
      sql`${table.refundSafeType} IS NULL OR ${table.refundSafeType} IN ('cash', 'wallet', 'card')`,
    ),
    check(
      'sale_returns_cash_requires_safe',
      sql`${table.cashRefund} = 0 OR ${table.refundSafeType} IS NOT NULL`,
    ),
  ],
);

export const saleReturnItems = pgTable(
  'sale_return_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    saleReturnId: uuid('sale_return_id')
      .notNull()
      .references(() => saleReturns.id, { onDelete: 'cascade' }),
    saleItemId: uuid('sale_item_id').references(() => saleItems.id, {
      onDelete: 'restrict',
    }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    productNameSnapshot: text('product_name_snapshot').notNull(),
    unitType: text('unit_type').notNull(),
    unitLabelSnapshot: text('unit_label_snapshot').notNull(),
    unitFactor: integer('unit_factor').notNull(),
    qty: integer('qty').notNull(),
    baseQty: integer('base_qty').notNull(),
    unitPrice: bigint('unit_price', { mode: 'number' }).notNull(),
    lineTotal: bigint('line_total', { mode: 'number' }).notNull(),
    unitCostSnapshot: bigint('unit_cost_snapshot', { mode: 'number' })
      .notNull()
      .default(0),
  },
  (table) => [
    index('sale_return_items_tenant_return_idx').on(
      table.tenantId,
      table.saleReturnId,
    ),
    index('sale_return_items_tenant_sale_item_idx').on(
      table.tenantId,
      table.saleItemId,
    ),
    index('sale_return_items_tenant_product_idx').on(
      table.tenantId,
      table.productId,
    ),
    check(
      'sale_return_items_unit_type_valid',
      sql`${table.unitType} IN ('minor', 'major')`,
    ),
    check('sale_return_items_unit_factor_positive', sql`${table.unitFactor} >= 1`),
    check('sale_return_items_qty_positive', sql`${table.qty} >= 1`),
    check(
      'sale_return_items_base_qty_consistent',
      sql`${table.baseQty} = ${table.qty} * ${table.unitFactor}`,
    ),
    check(
      'sale_return_items_unit_price_non_negative',
      sql`${table.unitPrice} >= 0`,
    ),
    check(
      'sale_return_items_line_total_consistent',
      sql`${table.lineTotal} = ${table.qty} * ${table.unitPrice}`,
    ),
    check(
      'sale_return_items_unit_cost_non_negative',
      sql`${table.unitCostSnapshot} >= 0`,
    ),
  ],
);

export const purchaseReturns = pgTable(
  'purchase_returns',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    returnNo: text('return_no').notNull(),
    mode: text('mode').notNull(),
    purchaseId: uuid('purchase_id').references(() => purchases.id, {
      onDelete: 'restrict',
    }),
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'restrict' }),
    supplierNameSnapshot: text('supplier_name_snapshot').notNull(),
    date: date('date', { mode: 'string' }).notNull(),
    itemsSubtotal: bigint('items_subtotal', { mode: 'number' }).notNull(),
    discountShare: bigint('discount_share', { mode: 'number' })
      .notNull()
      .default(0),
    totalRefund: bigint('total_refund', { mode: 'number' }).notNull(),
    creditApplied: bigint('credit_applied', { mode: 'number' })
      .notNull()
      .default(0),
    cashRefund: bigint('cash_refund', { mode: 'number' }).notNull().default(0),
    refundSafeType: text('refund_safe_type'),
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
    uniqueIndex('purchase_returns_tenant_return_no_uidx').on(
      table.tenantId,
      table.returnNo,
    ),
    index('purchase_returns_tenant_date_idx').on(table.tenantId, table.date),
    index('purchase_returns_tenant_purchase_idx').on(
      table.tenantId,
      table.purchaseId,
    ),
    index('purchase_returns_tenant_supplier_idx').on(
      table.tenantId,
      table.supplierId,
    ),
    check(
      'purchase_returns_mode_valid',
      sql`${table.mode} IN ('invoice', 'account')`,
    ),
    check(
      'purchase_returns_mode_refs_valid',
      sql`(${table.mode} = 'invoice' AND ${table.purchaseId} IS NOT NULL) OR (${table.mode} = 'account' AND ${table.purchaseId} IS NULL)`,
    ),
    check(
      'purchase_returns_items_subtotal_positive',
      sql`${table.itemsSubtotal} > 0`,
    ),
    check(
      'purchase_returns_discount_share_valid',
      sql`${table.discountShare} >= 0 AND ${table.discountShare} <= ${table.itemsSubtotal}`,
    ),
    check(
      'purchase_returns_total_refund_consistent',
      sql`${table.totalRefund} = ${table.itemsSubtotal} - ${table.discountShare}`,
    ),
    check(
      'purchase_returns_total_refund_positive',
      sql`${table.totalRefund} > 0`,
    ),
    check(
      'purchase_returns_settlement_non_negative',
      sql`${table.creditApplied} >= 0 AND ${table.cashRefund} >= 0`,
    ),
    check(
      'purchase_returns_settlement_consistent',
      sql`${table.creditApplied} + ${table.cashRefund} = ${table.totalRefund}`,
    ),
    check(
      'purchase_returns_safe_type_valid',
      sql`${table.refundSafeType} IS NULL OR ${table.refundSafeType} IN ('cash', 'wallet', 'card')`,
    ),
    check(
      'purchase_returns_cash_requires_safe',
      sql`${table.cashRefund} = 0 OR ${table.refundSafeType} IS NOT NULL`,
    ),
  ],
);

export const purchaseReturnItems = pgTable(
  'purchase_return_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    purchaseReturnId: uuid('purchase_return_id')
      .notNull()
      .references(() => purchaseReturns.id, { onDelete: 'cascade' }),
    purchaseItemId: uuid('purchase_item_id').references(() => purchaseItems.id, {
      onDelete: 'restrict',
    }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    productNameSnapshot: text('product_name_snapshot').notNull(),
    unitType: text('unit_type').notNull(),
    unitLabelSnapshot: text('unit_label_snapshot').notNull(),
    unitFactor: integer('unit_factor').notNull(),
    qty: integer('qty').notNull(),
    baseQty: integer('base_qty').notNull(),
    unitCost: bigint('unit_cost', { mode: 'number' }).notNull(),
    lineTotal: bigint('line_total', { mode: 'number' }).notNull(),
  },
  (table) => [
    index('purchase_return_items_tenant_return_idx').on(
      table.tenantId,
      table.purchaseReturnId,
    ),
    index('purchase_return_items_tenant_purchase_item_idx').on(
      table.tenantId,
      table.purchaseItemId,
    ),
    index('purchase_return_items_tenant_product_idx').on(
      table.tenantId,
      table.productId,
    ),
    check(
      'purchase_return_items_unit_type_valid',
      sql`${table.unitType} IN ('minor', 'major')`,
    ),
    check(
      'purchase_return_items_unit_factor_positive',
      sql`${table.unitFactor} >= 1`,
    ),
    check('purchase_return_items_qty_positive', sql`${table.qty} >= 1`),
    check(
      'purchase_return_items_base_qty_consistent',
      sql`${table.baseQty} = ${table.qty} * ${table.unitFactor}`,
    ),
    check(
      'purchase_return_items_unit_cost_non_negative',
      sql`${table.unitCost} >= 0`,
    ),
    check(
      'purchase_return_items_line_total_consistent',
      sql`${table.lineTotal} = ${table.qty} * ${table.unitCost}`,
    ),
  ],
);

export const cashierShifts = pgTable(
  'cashier_shifts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    cashierUserId: text('cashier_user_id').notNull(),
    status: text('status').notNull().default('open'),
    openingFloat: bigint('opening_float', { mode: 'number' })
      .notNull()
      .default(0),
    openedAt: timestamp('opened_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    closedByUserId: text('closed_by_user_id'),
    expectedCash: bigint('expected_cash', { mode: 'number' }),
    countedCash: bigint('counted_cash', { mode: 'number' }),
    varianceAmount: bigint('variance_amount', { mode: 'number' }),
    salesCount: integer('sales_count'),
    salesTotal: bigint('sales_total', { mode: 'number' }),
    cashSalesTotal: bigint('cash_sales_total', { mode: 'number' }),
    walletSalesTotal: bigint('wallet_sales_total', { mode: 'number' }),
    cardSalesTotal: bigint('card_sales_total', { mode: 'number' }),
    creditSalesTotal: bigint('credit_sales_total', { mode: 'number' }),
    cashCustomerPaymentsTotal: bigint('cash_customer_payments_total', {
      mode: 'number',
    }),
    cashReturnsTotal: bigint('cash_returns_total', { mode: 'number' }),
    cashExpensesTotal: bigint('cash_expenses_total', { mode: 'number' }),
    notes: text('notes').notNull().default(''),
    closingNotes: text('closing_notes').notNull().default(''),
  },
  (table) => [
    uniqueIndex('cashier_shifts_tenant_cashier_open_uidx')
      .on(table.tenantId, table.cashierUserId)
      .where(sql`${table.status} = 'open'`),
    index('cashier_shifts_tenant_opened_idx').on(
      table.tenantId,
      table.openedAt,
    ),
    check(
      'cashier_shifts_status_valid',
      sql`${table.status} IN ('open', 'closed')`,
    ),
    check(
      'cashier_shifts_opening_float_non_negative',
      sql`${table.openingFloat} >= 0`,
    ),
    check(
      'cashier_shifts_counted_cash_non_negative',
      sql`${table.countedCash} IS NULL OR ${table.countedCash} >= 0`,
    ),
    check(
      'cashier_shifts_close_state_consistent',
      sql`(${table.status} = 'open' AND ${table.closedAt} IS NULL) OR (${table.status} = 'closed' AND ${table.closedAt} IS NOT NULL AND ${table.countedCash} IS NOT NULL AND ${table.expectedCash} IS NOT NULL AND ${table.varianceAmount} = ${table.countedCash} - ${table.expectedCash})`,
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
export type SaleRow = typeof sales.$inferSelect;
export type SaleItemRow = typeof saleItems.$inferSelect;
export type PurchaseRow = typeof purchases.$inferSelect;
export type PurchaseItemRow = typeof purchaseItems.$inferSelect;
export type SaleReturnRow = typeof saleReturns.$inferSelect;
export type SaleReturnItemRow = typeof saleReturnItems.$inferSelect;
export type PurchaseReturnRow = typeof purchaseReturns.$inferSelect;
export type PurchaseReturnItemRow = typeof purchaseReturnItems.$inferSelect;
export type CashierShiftRow = typeof cashierShifts.$inferSelect;
