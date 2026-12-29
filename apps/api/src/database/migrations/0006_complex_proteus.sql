CREATE INDEX "customer_payments_tenant_cashier_created_idx" ON "customer_payments" USING btree ("tenant_id","created_by_user_id","created_at") WHERE "customer_payments"."cancelled_at" IS NULL;--> statement-breakpoint
CREATE INDEX "expenses_tenant_cashier_created_idx" ON "expenses" USING btree ("tenant_id","created_by_user_id","created_at") WHERE "expenses"."cancelled_at" IS NULL;--> statement-breakpoint
CREATE INDEX "idempotency_keys_created_at_idx" ON "idempotency_keys" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "products_tenant_active_name_idx" ON "products" USING btree ("tenant_id","name") WHERE "products"."is_active" = true;--> statement-breakpoint
CREATE INDEX "purchases_tenant_active_date_created_idx" ON "purchases" USING btree ("tenant_id","date","created_at") WHERE "purchases"."cancelled_at" IS NULL;--> statement-breakpoint
CREATE INDEX "sale_returns_tenant_cashier_created_idx" ON "sale_returns" USING btree ("tenant_id","created_by_user_id","created_at") WHERE "sale_returns"."cancelled_at" IS NULL;--> statement-breakpoint
CREATE INDEX "sales_tenant_active_date_created_idx" ON "sales" USING btree ("tenant_id","date","created_at") WHERE "sales"."cancelled_at" IS NULL;--> statement-breakpoint
CREATE INDEX "sales_tenant_cashier_created_idx" ON "sales" USING btree ("tenant_id","created_by_user_id","created_at") WHERE "sales"."cancelled_at" IS NULL;