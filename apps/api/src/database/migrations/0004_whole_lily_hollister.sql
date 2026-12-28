CREATE TABLE "purchase_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"purchase_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"product_name_snapshot" text NOT NULL,
	"product_company_snapshot" text DEFAULT '' NOT NULL,
	"unit_type" text NOT NULL,
	"unit_label_snapshot" text NOT NULL,
	"unit_factor" integer NOT NULL,
	"qty" integer NOT NULL,
	"base_qty" integer NOT NULL,
	"unit_cost" bigint NOT NULL,
	"base_unit_cost" bigint NOT NULL,
	"line_total" bigint NOT NULL,
	CONSTRAINT "purchase_items_unit_type_valid" CHECK ("purchase_items"."unit_type" IN ('minor', 'major')),
	CONSTRAINT "purchase_items_unit_factor_positive" CHECK ("purchase_items"."unit_factor" >= 1),
	CONSTRAINT "purchase_items_qty_positive" CHECK ("purchase_items"."qty" >= 1),
	CONSTRAINT "purchase_items_base_qty_consistent" CHECK ("purchase_items"."base_qty" = "purchase_items"."qty" * "purchase_items"."unit_factor"),
	CONSTRAINT "purchase_items_unit_cost_non_negative" CHECK ("purchase_items"."unit_cost" >= 0),
	CONSTRAINT "purchase_items_base_unit_cost_non_negative" CHECK ("purchase_items"."base_unit_cost" >= 0),
	CONSTRAINT "purchase_items_line_total_consistent" CHECK ("purchase_items"."line_total" = "purchase_items"."qty" * "purchase_items"."unit_cost")
);
--> statement-breakpoint
CREATE TABLE "purchase_return_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"purchase_return_id" uuid NOT NULL,
	"purchase_item_id" uuid,
	"product_id" uuid NOT NULL,
	"product_name_snapshot" text NOT NULL,
	"unit_type" text NOT NULL,
	"unit_label_snapshot" text NOT NULL,
	"unit_factor" integer NOT NULL,
	"qty" integer NOT NULL,
	"base_qty" integer NOT NULL,
	"unit_cost" bigint NOT NULL,
	"line_total" bigint NOT NULL,
	CONSTRAINT "purchase_return_items_unit_type_valid" CHECK ("purchase_return_items"."unit_type" IN ('minor', 'major')),
	CONSTRAINT "purchase_return_items_unit_factor_positive" CHECK ("purchase_return_items"."unit_factor" >= 1),
	CONSTRAINT "purchase_return_items_qty_positive" CHECK ("purchase_return_items"."qty" >= 1),
	CONSTRAINT "purchase_return_items_base_qty_consistent" CHECK ("purchase_return_items"."base_qty" = "purchase_return_items"."qty" * "purchase_return_items"."unit_factor"),
	CONSTRAINT "purchase_return_items_unit_cost_non_negative" CHECK ("purchase_return_items"."unit_cost" >= 0),
	CONSTRAINT "purchase_return_items_line_total_consistent" CHECK ("purchase_return_items"."line_total" = "purchase_return_items"."qty" * "purchase_return_items"."unit_cost")
);
--> statement-breakpoint
CREATE TABLE "purchase_returns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"return_no" text NOT NULL,
	"mode" text NOT NULL,
	"purchase_id" uuid,
	"supplier_id" uuid NOT NULL,
	"supplier_name_snapshot" text NOT NULL,
	"date" date NOT NULL,
	"items_subtotal" bigint NOT NULL,
	"discount_share" bigint DEFAULT 0 NOT NULL,
	"total_refund" bigint NOT NULL,
	"credit_applied" bigint DEFAULT 0 NOT NULL,
	"cash_refund" bigint DEFAULT 0 NOT NULL,
	"refund_safe_type" text,
	"notes" text DEFAULT '' NOT NULL,
	"created_by_user_id" text NOT NULL,
	"cancelled_at" timestamp with time zone,
	"cancelled_by_user_id" text,
	"cancel_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "purchase_returns_mode_valid" CHECK ("purchase_returns"."mode" IN ('invoice', 'account')),
	CONSTRAINT "purchase_returns_mode_refs_valid" CHECK (("purchase_returns"."mode" = 'invoice' AND "purchase_returns"."purchase_id" IS NOT NULL) OR ("purchase_returns"."mode" = 'account' AND "purchase_returns"."purchase_id" IS NULL)),
	CONSTRAINT "purchase_returns_items_subtotal_positive" CHECK ("purchase_returns"."items_subtotal" > 0),
	CONSTRAINT "purchase_returns_discount_share_valid" CHECK ("purchase_returns"."discount_share" >= 0 AND "purchase_returns"."discount_share" <= "purchase_returns"."items_subtotal"),
	CONSTRAINT "purchase_returns_total_refund_consistent" CHECK ("purchase_returns"."total_refund" = "purchase_returns"."items_subtotal" - "purchase_returns"."discount_share"),
	CONSTRAINT "purchase_returns_total_refund_positive" CHECK ("purchase_returns"."total_refund" > 0),
	CONSTRAINT "purchase_returns_settlement_non_negative" CHECK ("purchase_returns"."credit_applied" >= 0 AND "purchase_returns"."cash_refund" >= 0),
	CONSTRAINT "purchase_returns_settlement_consistent" CHECK ("purchase_returns"."credit_applied" + "purchase_returns"."cash_refund" = "purchase_returns"."total_refund"),
	CONSTRAINT "purchase_returns_safe_type_valid" CHECK ("purchase_returns"."refund_safe_type" IS NULL OR "purchase_returns"."refund_safe_type" IN ('cash', 'wallet', 'card')),
	CONSTRAINT "purchase_returns_cash_requires_safe" CHECK ("purchase_returns"."cash_refund" = 0 OR "purchase_returns"."refund_safe_type" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "purchases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"purchase_no" text NOT NULL,
	"supplier_invoice_ref" text DEFAULT '' NOT NULL,
	"supplier_id" uuid NOT NULL,
	"supplier_name_snapshot" text NOT NULL,
	"date" date NOT NULL,
	"subtotal" bigint NOT NULL,
	"discount_amount" bigint DEFAULT 0 NOT NULL,
	"total" bigint NOT NULL,
	"paid_cash" bigint DEFAULT 0 NOT NULL,
	"paid_wallet" bigint DEFAULT 0 NOT NULL,
	"paid_card" bigint DEFAULT 0 NOT NULL,
	"paid_total" bigint DEFAULT 0 NOT NULL,
	"remaining_amount" bigint DEFAULT 0 NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_by_user_id" text NOT NULL,
	"cancelled_at" timestamp with time zone,
	"cancelled_by_user_id" text,
	"cancel_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "purchases_subtotal_positive" CHECK ("purchases"."subtotal" > 0),
	CONSTRAINT "purchases_discount_valid" CHECK ("purchases"."discount_amount" >= 0 AND "purchases"."discount_amount" <= "purchases"."subtotal"),
	CONSTRAINT "purchases_total_consistent" CHECK ("purchases"."total" = "purchases"."subtotal" - "purchases"."discount_amount"),
	CONSTRAINT "purchases_paid_non_negative" CHECK ("purchases"."paid_cash" >= 0 AND "purchases"."paid_wallet" >= 0 AND "purchases"."paid_card" >= 0),
	CONSTRAINT "purchases_paid_total_consistent" CHECK ("purchases"."paid_total" = "purchases"."paid_cash" + "purchases"."paid_wallet" + "purchases"."paid_card"),
	CONSTRAINT "purchases_paid_total_lte_total" CHECK ("purchases"."paid_total" <= "purchases"."total"),
	CONSTRAINT "purchases_remaining_consistent" CHECK ("purchases"."remaining_amount" = "purchases"."total" - "purchases"."paid_total")
);
--> statement-breakpoint
CREATE TABLE "sale_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"sale_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"product_name_snapshot" text NOT NULL,
	"product_company_snapshot" text DEFAULT '' NOT NULL,
	"unit_type" text NOT NULL,
	"unit_label_snapshot" text NOT NULL,
	"unit_factor" integer NOT NULL,
	"qty" integer NOT NULL,
	"base_qty" integer NOT NULL,
	"unit_price" bigint NOT NULL,
	"line_total" bigint NOT NULL,
	"unit_cost_snapshot" bigint DEFAULT 0 NOT NULL,
	CONSTRAINT "sale_items_unit_type_valid" CHECK ("sale_items"."unit_type" IN ('minor', 'major')),
	CONSTRAINT "sale_items_unit_factor_positive" CHECK ("sale_items"."unit_factor" >= 1),
	CONSTRAINT "sale_items_qty_positive" CHECK ("sale_items"."qty" >= 1),
	CONSTRAINT "sale_items_base_qty_consistent" CHECK ("sale_items"."base_qty" = "sale_items"."qty" * "sale_items"."unit_factor"),
	CONSTRAINT "sale_items_unit_price_non_negative" CHECK ("sale_items"."unit_price" >= 0),
	CONSTRAINT "sale_items_line_total_consistent" CHECK ("sale_items"."line_total" = "sale_items"."qty" * "sale_items"."unit_price"),
	CONSTRAINT "sale_items_unit_cost_non_negative" CHECK ("sale_items"."unit_cost_snapshot" >= 0)
);
--> statement-breakpoint
CREATE TABLE "sale_return_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"sale_return_id" uuid NOT NULL,
	"sale_item_id" uuid,
	"product_id" uuid NOT NULL,
	"product_name_snapshot" text NOT NULL,
	"unit_type" text NOT NULL,
	"unit_label_snapshot" text NOT NULL,
	"unit_factor" integer NOT NULL,
	"qty" integer NOT NULL,
	"base_qty" integer NOT NULL,
	"unit_price" bigint NOT NULL,
	"line_total" bigint NOT NULL,
	"unit_cost_snapshot" bigint DEFAULT 0 NOT NULL,
	CONSTRAINT "sale_return_items_unit_type_valid" CHECK ("sale_return_items"."unit_type" IN ('minor', 'major')),
	CONSTRAINT "sale_return_items_unit_factor_positive" CHECK ("sale_return_items"."unit_factor" >= 1),
	CONSTRAINT "sale_return_items_qty_positive" CHECK ("sale_return_items"."qty" >= 1),
	CONSTRAINT "sale_return_items_base_qty_consistent" CHECK ("sale_return_items"."base_qty" = "sale_return_items"."qty" * "sale_return_items"."unit_factor"),
	CONSTRAINT "sale_return_items_unit_price_non_negative" CHECK ("sale_return_items"."unit_price" >= 0),
	CONSTRAINT "sale_return_items_line_total_consistent" CHECK ("sale_return_items"."line_total" = "sale_return_items"."qty" * "sale_return_items"."unit_price"),
	CONSTRAINT "sale_return_items_unit_cost_non_negative" CHECK ("sale_return_items"."unit_cost_snapshot" >= 0)
);
--> statement-breakpoint
CREATE TABLE "sale_returns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"return_no" text NOT NULL,
	"mode" text NOT NULL,
	"sale_id" uuid,
	"customer_id" uuid,
	"customer_name_snapshot" text DEFAULT '' NOT NULL,
	"date" date NOT NULL,
	"items_subtotal" bigint NOT NULL,
	"discount_share" bigint DEFAULT 0 NOT NULL,
	"net_subtotal" bigint NOT NULL,
	"tax_share" bigint DEFAULT 0 NOT NULL,
	"total_refund" bigint NOT NULL,
	"credit_applied" bigint DEFAULT 0 NOT NULL,
	"cash_refund" bigint DEFAULT 0 NOT NULL,
	"refund_safe_type" text,
	"notes" text DEFAULT '' NOT NULL,
	"created_by_user_id" text NOT NULL,
	"cancelled_at" timestamp with time zone,
	"cancelled_by_user_id" text,
	"cancel_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sale_returns_mode_valid" CHECK ("sale_returns"."mode" IN ('invoice', 'account')),
	CONSTRAINT "sale_returns_mode_refs_valid" CHECK (("sale_returns"."mode" = 'invoice' AND "sale_returns"."sale_id" IS NOT NULL) OR ("sale_returns"."mode" = 'account' AND "sale_returns"."sale_id" IS NULL AND "sale_returns"."customer_id" IS NOT NULL)),
	CONSTRAINT "sale_returns_items_subtotal_positive" CHECK ("sale_returns"."items_subtotal" > 0),
	CONSTRAINT "sale_returns_discount_share_valid" CHECK ("sale_returns"."discount_share" >= 0 AND "sale_returns"."discount_share" <= "sale_returns"."items_subtotal"),
	CONSTRAINT "sale_returns_net_subtotal_consistent" CHECK ("sale_returns"."net_subtotal" = "sale_returns"."items_subtotal" - "sale_returns"."discount_share"),
	CONSTRAINT "sale_returns_tax_share_non_negative" CHECK ("sale_returns"."tax_share" >= 0),
	CONSTRAINT "sale_returns_total_refund_consistent" CHECK ("sale_returns"."total_refund" = "sale_returns"."net_subtotal" + "sale_returns"."tax_share"),
	CONSTRAINT "sale_returns_total_refund_positive" CHECK ("sale_returns"."total_refund" > 0),
	CONSTRAINT "sale_returns_settlement_non_negative" CHECK ("sale_returns"."credit_applied" >= 0 AND "sale_returns"."cash_refund" >= 0),
	CONSTRAINT "sale_returns_settlement_consistent" CHECK ("sale_returns"."credit_applied" + "sale_returns"."cash_refund" = "sale_returns"."total_refund"),
	CONSTRAINT "sale_returns_safe_type_valid" CHECK ("sale_returns"."refund_safe_type" IS NULL OR "sale_returns"."refund_safe_type" IN ('cash', 'wallet', 'card')),
	CONSTRAINT "sale_returns_cash_requires_safe" CHECK ("sale_returns"."cash_refund" = 0 OR "sale_returns"."refund_safe_type" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "sales" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"invoice_no" text NOT NULL,
	"customer_id" uuid,
	"customer_name_snapshot" text DEFAULT '' NOT NULL,
	"date" date NOT NULL,
	"subtotal" bigint NOT NULL,
	"discount_amount" bigint DEFAULT 0 NOT NULL,
	"tax_rate_bps" integer DEFAULT 0 NOT NULL,
	"tax_amount" bigint DEFAULT 0 NOT NULL,
	"total" bigint NOT NULL,
	"paid_cash" bigint DEFAULT 0 NOT NULL,
	"paid_wallet" bigint DEFAULT 0 NOT NULL,
	"paid_card" bigint DEFAULT 0 NOT NULL,
	"paid_total" bigint DEFAULT 0 NOT NULL,
	"remaining_amount" bigint DEFAULT 0 NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_by_user_id" text NOT NULL,
	"cancelled_at" timestamp with time zone,
	"cancelled_by_user_id" text,
	"cancel_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sales_subtotal_positive" CHECK ("sales"."subtotal" > 0),
	CONSTRAINT "sales_discount_valid" CHECK ("sales"."discount_amount" >= 0 AND "sales"."discount_amount" <= "sales"."subtotal"),
	CONSTRAINT "sales_tax_rate_valid" CHECK ("sales"."tax_rate_bps" >= 0 AND "sales"."tax_rate_bps" <= 5000),
	CONSTRAINT "sales_tax_amount_non_negative" CHECK ("sales"."tax_amount" >= 0),
	CONSTRAINT "sales_total_consistent" CHECK ("sales"."total" = "sales"."subtotal" - "sales"."discount_amount" + "sales"."tax_amount"),
	CONSTRAINT "sales_paid_non_negative" CHECK ("sales"."paid_cash" >= 0 AND "sales"."paid_wallet" >= 0 AND "sales"."paid_card" >= 0),
	CONSTRAINT "sales_paid_total_consistent" CHECK ("sales"."paid_total" = "sales"."paid_cash" + "sales"."paid_wallet" + "sales"."paid_card"),
	CONSTRAINT "sales_paid_total_lte_total" CHECK ("sales"."paid_total" <= "sales"."total"),
	CONSTRAINT "sales_remaining_consistent" CHECK ("sales"."remaining_amount" = "sales"."total" - "sales"."paid_total"),
	CONSTRAINT "sales_credit_requires_customer" CHECK ("sales"."remaining_amount" = 0 OR "sales"."customer_id" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "tenant_settings" ADD COLUMN "next_purchase_serial" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "tenant_settings" ADD COLUMN "next_sale_return_serial" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "tenant_settings" ADD COLUMN "next_purchase_return_serial" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_items" ADD CONSTRAINT "purchase_items_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_items" ADD CONSTRAINT "purchase_items_purchase_id_purchases_id_fk" FOREIGN KEY ("purchase_id") REFERENCES "public"."purchases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_items" ADD CONSTRAINT "purchase_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_return_items" ADD CONSTRAINT "purchase_return_items_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_return_items" ADD CONSTRAINT "purchase_return_items_purchase_return_id_purchase_returns_id_fk" FOREIGN KEY ("purchase_return_id") REFERENCES "public"."purchase_returns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_return_items" ADD CONSTRAINT "purchase_return_items_purchase_item_id_purchase_items_id_fk" FOREIGN KEY ("purchase_item_id") REFERENCES "public"."purchase_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_return_items" ADD CONSTRAINT "purchase_return_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_purchase_id_purchases_id_fk" FOREIGN KEY ("purchase_id") REFERENCES "public"."purchases"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_sale_id_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "public"."sales"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_return_items" ADD CONSTRAINT "sale_return_items_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_return_items" ADD CONSTRAINT "sale_return_items_sale_return_id_sale_returns_id_fk" FOREIGN KEY ("sale_return_id") REFERENCES "public"."sale_returns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_return_items" ADD CONSTRAINT "sale_return_items_sale_item_id_sale_items_id_fk" FOREIGN KEY ("sale_item_id") REFERENCES "public"."sale_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_return_items" ADD CONSTRAINT "sale_return_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_returns" ADD CONSTRAINT "sale_returns_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_returns" ADD CONSTRAINT "sale_returns_sale_id_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "public"."sales"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_returns" ADD CONSTRAINT "sale_returns_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "purchase_items_tenant_purchase_idx" ON "purchase_items" USING btree ("tenant_id","purchase_id");--> statement-breakpoint
CREATE INDEX "purchase_items_tenant_product_idx" ON "purchase_items" USING btree ("tenant_id","product_id");--> statement-breakpoint
CREATE INDEX "purchase_return_items_tenant_return_idx" ON "purchase_return_items" USING btree ("tenant_id","purchase_return_id");--> statement-breakpoint
CREATE INDEX "purchase_return_items_tenant_purchase_item_idx" ON "purchase_return_items" USING btree ("tenant_id","purchase_item_id");--> statement-breakpoint
CREATE INDEX "purchase_return_items_tenant_product_idx" ON "purchase_return_items" USING btree ("tenant_id","product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "purchase_returns_tenant_return_no_uidx" ON "purchase_returns" USING btree ("tenant_id","return_no");--> statement-breakpoint
CREATE INDEX "purchase_returns_tenant_date_idx" ON "purchase_returns" USING btree ("tenant_id","date");--> statement-breakpoint
CREATE INDEX "purchase_returns_tenant_purchase_idx" ON "purchase_returns" USING btree ("tenant_id","purchase_id");--> statement-breakpoint
CREATE INDEX "purchase_returns_tenant_supplier_idx" ON "purchase_returns" USING btree ("tenant_id","supplier_id");--> statement-breakpoint
CREATE UNIQUE INDEX "purchases_tenant_purchase_no_uidx" ON "purchases" USING btree ("tenant_id","purchase_no");--> statement-breakpoint
CREATE INDEX "purchases_tenant_date_idx" ON "purchases" USING btree ("tenant_id","date");--> statement-breakpoint
CREATE INDEX "purchases_tenant_supplier_date_idx" ON "purchases" USING btree ("tenant_id","supplier_id","date");--> statement-breakpoint
CREATE INDEX "sale_items_tenant_sale_idx" ON "sale_items" USING btree ("tenant_id","sale_id");--> statement-breakpoint
CREATE INDEX "sale_items_tenant_product_idx" ON "sale_items" USING btree ("tenant_id","product_id");--> statement-breakpoint
CREATE INDEX "sale_return_items_tenant_return_idx" ON "sale_return_items" USING btree ("tenant_id","sale_return_id");--> statement-breakpoint
CREATE INDEX "sale_return_items_tenant_sale_item_idx" ON "sale_return_items" USING btree ("tenant_id","sale_item_id");--> statement-breakpoint
CREATE INDEX "sale_return_items_tenant_product_idx" ON "sale_return_items" USING btree ("tenant_id","product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sale_returns_tenant_return_no_uidx" ON "sale_returns" USING btree ("tenant_id","return_no");--> statement-breakpoint
CREATE INDEX "sale_returns_tenant_date_idx" ON "sale_returns" USING btree ("tenant_id","date");--> statement-breakpoint
CREATE INDEX "sale_returns_tenant_sale_idx" ON "sale_returns" USING btree ("tenant_id","sale_id");--> statement-breakpoint
CREATE INDEX "sale_returns_tenant_customer_idx" ON "sale_returns" USING btree ("tenant_id","customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sales_tenant_invoice_no_uidx" ON "sales" USING btree ("tenant_id","invoice_no");--> statement-breakpoint
CREATE INDEX "sales_tenant_date_idx" ON "sales" USING btree ("tenant_id","date");--> statement-breakpoint
CREATE INDEX "sales_tenant_customer_date_idx" ON "sales" USING btree ("tenant_id","customer_id","date");
--> statement-breakpoint
ALTER TABLE "sales" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sales" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "sales_tenant_isolation" ON "sales";--> statement-breakpoint
CREATE POLICY "sales_tenant_isolation"
  ON "sales"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "sale_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sale_items" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "sale_items_tenant_isolation" ON "sale_items";--> statement-breakpoint
CREATE POLICY "sale_items_tenant_isolation"
  ON "sale_items"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "purchases" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "purchases" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "purchases_tenant_isolation" ON "purchases";--> statement-breakpoint
CREATE POLICY "purchases_tenant_isolation"
  ON "purchases"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "purchase_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "purchase_items" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "purchase_items_tenant_isolation" ON "purchase_items";--> statement-breakpoint
CREATE POLICY "purchase_items_tenant_isolation"
  ON "purchase_items"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "sale_returns" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sale_returns" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "sale_returns_tenant_isolation" ON "sale_returns";--> statement-breakpoint
CREATE POLICY "sale_returns_tenant_isolation"
  ON "sale_returns"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "sale_return_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sale_return_items" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "sale_return_items_tenant_isolation" ON "sale_return_items";--> statement-breakpoint
CREATE POLICY "sale_return_items_tenant_isolation"
  ON "sale_return_items"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "purchase_returns" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "purchase_returns" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "purchase_returns_tenant_isolation" ON "purchase_returns";--> statement-breakpoint
CREATE POLICY "purchase_returns_tenant_isolation"
  ON "purchase_returns"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "purchase_return_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "purchase_return_items" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "purchase_return_items_tenant_isolation" ON "purchase_return_items";--> statement-breakpoint
CREATE POLICY "purchase_return_items_tenant_isolation"
  ON "purchase_return_items"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);--> statement-breakpoint

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
    GRANT USAGE ON SCHEMA public TO app_user;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
      "tenants",
      "tenant_settings",
      "idempotency_keys",
      "categories",
      "units",
      "products",
      "customers",
      "suppliers",
      "customer_payments",
      "supplier_payments",
      "expenses",
      "owner_transactions",
      "safe_transfers",
      "sales",
      "sale_items",
      "purchases",
      "purchase_items",
      "sale_returns",
      "sale_return_items",
      "purchase_returns",
      "purchase_return_items"
    TO app_user;
  END IF;
END
$$;