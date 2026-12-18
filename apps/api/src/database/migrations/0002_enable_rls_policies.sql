-- Enforce Row-Level Security on tenant-scoped tables.
-- Uses NULLIF(..., '')::uuid so unset/empty app.current_tenant_id fails closed (0 rows visible, writes rejected).
ALTER TABLE "tenant_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tenant_settings" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_settings_tenant_isolation" ON "tenant_settings";
CREATE POLICY "tenant_settings_tenant_isolation"
  ON "tenant_settings"
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- Ensure the least-privilege app_user role (if present) can query public tables under RLS.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
    GRANT USAGE ON SCHEMA public TO app_user;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "tenants", "tenant_settings" TO app_user;
  END IF;
END
$$;
