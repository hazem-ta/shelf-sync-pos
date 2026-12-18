---
name: saas-pos-architecture
description: >-
  Project-specific architecture, managed services, Clerk Auth/RBAC, and Neon
  Lakebase Postgres RLS conventions for shelf-sync-pos. Use when adding or
  modifying API modules, database tables, migrations, guards, or frontend routes.
---

# Shelf Sync POS — SaaS Architecture Conventions

## Build vs. Buy Rule
Before designing or implementing non-core infrastructure (auth, RBAC, storage, email, rate limiting, queues, monitoring, billing), search online for established managed services and propose them before writing custom code.

## Managed Services Stack
- **Database:** Neon Lakebase Postgres (`pg` Pool + Drizzle ORM).
  - Runtime traffic uses pooled `DATABASE_URL_APP_USER` (fallback `DATABASE_URL`).
  - Migrations (`drizzle-kit`) MUST use direct `DATABASE_URL_UNPOOLED`.
  - Development uses Neon branches (`neon checkout <branch> --create`).
- **Auth & Multi-Tenant RBAC:** Clerk (`@clerk/clerk-react` + `@clerk/backend`).
  - Do NOT create custom `users`, password hash, or `refresh_tokens` tables.
  - Every Clerk Organization maps 1:1 to a `tenants` row via `clerk_org_id`.
  - Protect tenant endpoints with `@UseGuards(ClerkAuthGuard, TenantGuard)` and `@UseGuards(..., PermissionsGuard)` + `@RequirePermissions(...)`.
- **Rate Limiting / Caching:** Upstash Redis (`RateLimitGuard`, graceful no-op when env vars are unset in unit tests).
- **Files / Emails / Monitoring:** Neon Object Storage (Phase 2), Resend (Phase 3/4), Sentry (Phase 4).

## Mandatory PostgreSQL & Domain Rules
1. **RLS on Every New Tenant Table:** Every business table MUST have `tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE` and a hand-written SQL migration adding:
   - `ALTER TABLE <table> ENABLE ROW LEVEL SECURITY;`
   - `ALTER TABLE <table> FORCE ROW LEVEL SECURITY;`
   - Fail-closed policy using `tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid`
   - `GRANT SELECT, INSERT, UPDATE, DELETE` to `app_user` (inside `IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user')`).
2. **Always Scope Queries with `withTenant`:** Execute all tenant table reads/writes inside `databaseService.withTenant(tenantId, async (tx) => ...)`.
3. **Concurrency Locking:** Before checking derived non-negative balances (safes, customers, suppliers, returnable quantities), call `await acquireAdvisoryLock(tx, ...)` from `src/database/pg-helpers.ts`.
4. **Safe BigInt Sums:** Convert all Postgres `SUM(bigint)` results with `parsePgBigInt()` from `src/database/pg-helpers.ts`.
5. **NestJS DI + Vitest:** Always annotate NestJS constructor injections with `@Inject(...)` so Vitest unit tests run cleanly without SWC decorator metadata transforms.
