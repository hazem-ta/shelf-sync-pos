import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../config/env';
import { DatabaseService } from './database.service';
import { tenants, tenantSettings } from './schema';

const shouldRunDbTests = process.env.RUN_DB_TESTS === '1';

describe.skipIf(!shouldRunDbTests)(
  'PostgreSQL RLS tenant isolation (live app_user)',
  () => {
    it('enforces row-level security for reads and writes under app_user', async () => {
      const env = loadEnv();
      const appUserUrl = env.DATABASE_URL_APP_USER;
      expect(
        appUserUrl,
        'DATABASE_URL_APP_USER must be configured when RUN_DB_TESTS=1',
      ).toBeTruthy();

      const dbService = new DatabaseService({ databaseUrl: appUserUrl });
      const db = dbService.getDb();

      const suffix = randomUUID().slice(0, 8);
      const createdTenantIds: string[] = [];

      try {
        // 1. Verify connected role does NOT have BYPASSRLS
        const roleCheck = await db.execute<{
          current_user: string;
          rolbypassrls: boolean;
        }>(
          sql`SELECT current_user, rolbypassrls FROM pg_roles WHERE rolname = current_user`,
        );
        expect(roleCheck.rows[0]?.rolbypassrls).toBe(false);

        // 2. Insert two isolated test tenants + tenant_settings
        const [tenantA] = await db
          .insert(tenants)
          .values({
            clerkOrgId: `org_rls_a_${suffix}`,
            name: `RLS Tenant A ${suffix}`,
            slug: `rls-tenant-a-${suffix}`,
          })
          .returning();
        createdTenantIds.push(tenantA.id);

        const [tenantB] = await db
          .insert(tenants)
          .values({
            clerkOrgId: `org_rls_b_${suffix}`,
            name: `RLS Tenant B ${suffix}`,
            slug: `rls-tenant-b-${suffix}`,
          })
          .returning();
        createdTenantIds.push(tenantB.id);

        await dbService.withTenant(tenantA.id, async (tx) => {
          await tx.insert(tenantSettings).values({
            tenantId: tenantA.id,
            shopName: `Shop A ${suffix}`,
          });
        });

        await dbService.withTenant(tenantB.id, async (tx) => {
          await tx.insert(tenantSettings).values({
            tenantId: tenantB.id,
            shopName: `Shop B ${suffix}`,
          });
        });

        // 3. Inside Tenant A context, SELECT * FROM tenant_settings returns ONLY Tenant A
        const rowsForA = await dbService.withTenant(tenantA.id, async (tx) =>
          tx.select().from(tenantSettings),
        );
        expect(rowsForA).toHaveLength(1);
        expect(rowsForA[0]?.tenantId).toBe(tenantA.id);
        expect(rowsForA[0]?.shopName).toBe(`Shop A ${suffix}`);

        // 4. Inside Tenant B context, SELECT * FROM tenant_settings returns ONLY Tenant B
        const rowsForB = await dbService.withTenant(tenantB.id, async (tx) =>
          tx.select().from(tenantSettings),
        );
        expect(rowsForB).toHaveLength(1);
        expect(rowsForB[0]?.tenantId).toBe(tenantB.id);
        expect(rowsForB[0]?.shopName).toBe(`Shop B ${suffix}`);

        // 5. Without app.current_tenant_id, SELECT * FROM tenant_settings returns 0 rows (fail-closed)
        const rowsWithoutTenant = await db.select().from(tenantSettings);
        expect(rowsWithoutTenant).toHaveLength(0);

        // 6. Inside Tenant A context, attempting to INSERT a row for Tenant B fails with RLS violation
        await expect(
          dbService.withTenant(tenantA.id, async (tx) => {
            await tx.insert(tenantSettings).values({
              tenantId: tenantB.id,
              shopName: 'Cross-tenant write attempt',
            });
          }),
        ).rejects.toThrow();
      } finally {
        for (const tenantId of createdTenantIds) {
          try {
            await dbService.withTenant(tenantId, async (tx) => {
              await tx
                .delete(tenantSettings)
                .where(eq(tenantSettings.tenantId, tenantId));
            });
          } catch {
            // Ignore cleanup errors for partially created rows
          }
          try {
            await db.delete(tenants).where(eq(tenants.id, tenantId));
          } catch {
            // Ignore cleanup errors
          }
        }
        await dbService.onModuleDestroy();
      }
    }, 30_000);
  },
);
