CREATE TABLE "cashier_shifts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"cashier_user_id" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"opening_float" bigint DEFAULT 0 NOT NULL,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	"closed_by_user_id" text,
	"expected_cash" bigint,
	"counted_cash" bigint,
	"variance_amount" bigint,
	"sales_count" integer,
	"sales_total" bigint,
	"cash_sales_total" bigint,
	"wallet_sales_total" bigint,
	"card_sales_total" bigint,
	"credit_sales_total" bigint,
	"cash_customer_payments_total" bigint,
	"cash_returns_total" bigint,
	"cash_expenses_total" bigint,
	"notes" text DEFAULT '' NOT NULL,
	"closing_notes" text DEFAULT '' NOT NULL,
	CONSTRAINT "cashier_shifts_status_valid" CHECK ("cashier_shifts"."status" IN ('open', 'closed')),
	CONSTRAINT "cashier_shifts_opening_float_non_negative" CHECK ("cashier_shifts"."opening_float" >= 0),
	CONSTRAINT "cashier_shifts_counted_cash_non_negative" CHECK ("cashier_shifts"."counted_cash" IS NULL OR "cashier_shifts"."counted_cash" >= 0),
	CONSTRAINT "cashier_shifts_close_state_consistent" CHECK (("cashier_shifts"."status" = 'open' AND "cashier_shifts"."closed_at" IS NULL) OR ("cashier_shifts"."status" = 'closed' AND "cashier_shifts"."closed_at" IS NOT NULL AND "cashier_shifts"."counted_cash" IS NOT NULL AND "cashier_shifts"."expected_cash" IS NOT NULL AND "cashier_shifts"."variance_amount" = "cashier_shifts"."counted_cash" - "cashier_shifts"."expected_cash"))
);
--> statement-breakpoint
ALTER TABLE "cashier_shifts" ADD CONSTRAINT "cashier_shifts_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cashier_shifts_tenant_cashier_open_uidx" ON "cashier_shifts" USING btree ("tenant_id","cashier_user_id") WHERE "cashier_shifts"."status" = 'open';--> statement-breakpoint
CREATE INDEX "cashier_shifts_tenant_opened_idx" ON "cashier_shifts" USING btree ("tenant_id","opened_at");
--> statement-breakpoint
ALTER TABLE "cashier_shifts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cashier_shifts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "cashier_shifts_tenant_isolation" ON "cashier_shifts";--> statement-breakpoint
CREATE POLICY "cashier_shifts_tenant_isolation"
  ON "cashier_shifts"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);--> statement-breakpoint

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "cashier_shifts" TO app_user;
  END IF;
END
$$;