# `shelf-sync-pos` — SaaS POS Architecture & Implementation Plan (v3)

> Uses established, production-grade managed services (**Clerk**, **Neon Lakebase Postgres + Object Storage**, **Upstash Redis**, **Resend**, **Sentry**) so we focus our engineering effort on rock-solid POS domain & accounting logic.

---

## 1. Locked-In Tech Stack & Managed Services

| Layer | Service / Tool | Purpose | Status |
| :--- | :--- | :--- | :--- |
| **Monorepo** | `pnpm` workspaces (`packages/shared`, `apps/api`, `apps/web`) | Shared TypeScript types, Zod schemas, float-free money & quantity math | Phase 0 ✅ |
| **Backend (`apps/api`)** | **NestJS** (TypeScript) + Swagger (`/docs`) | Modular DI, Clerk Auth/Tenant/Permission Guards, global filters | Phase 0–1 ✅ |
| **Frontend (`apps/web`)** | **React + Vite + TanStack Router + TanStack Query + Tailwind + shadcn/ui (RTL)** | Fast Arabic RTL POS SPA, keyboard/barcode checkout, 80mm thermal & A4 print | Phase 0–1 ✅ |
| **Database** | **Neon Lakebase Postgres** (`pg` Pool + Drizzle ORM) | Pooled `DATABASE_URL_APP_USER`/`DATABASE_URL` for runtime; direct `DATABASE_URL_UNPOOLED` for migrations; Neon branches (`dev`, `production`) | Phase 0–1 ✅ |
| **Auth & Multi-Tenant RBAC** | **Clerk** (`@clerk/clerk-react` + `@clerk/backend`) | Sign-in/up, **Organizations** (1 Org = 1 Shop Tenant), **Custom POS Roles & Permissions** (`owner`, `manager`, `cashier`), staff email invites, drop-in React UI, Bearer JWT verification in NestJS | Phase 1 ✅ |
| **Rate Limiting & Caching** | **Upstash Redis** (`@upstash/ratelimit` + `@upstash/redis`) | Serverless HTTP rate limiting and hot-read caching (keeps Neon able to scale to zero) | Phase 1 ✅ (wiring) |
| **File Storage** | **Neon Object Storage** (S3-compatible, branches with DB) | Shop logos, product images (`pos-assets` private bucket via `files-sdk/neon`), and exported statement/invoice PDFs | Phase 2 ✅ |
| **Transactional Email** | **Resend** | Invoice receipt emails & low-stock alerts (graceful no-op when unconfigured in dev) | Phase 3 ✅ |
| **Error Monitoring** | **Sentry** (`@sentry/nestjs` + `@sentry/react`) | Full-stack error tracking & React ErrorBoundary (graceful no-op when DSN unset in dev) | Phase 4 ✅ |

---

## 2. Financial, Concurrency & Security Invariants

1. **Integer Piastre Money (`BIGINT`):** All prices, totals, discounts, payments, refunds, and expenses are integer piastres. Postgres `SUM(bigint)` returns `numeric` (string in `pg`) — all derived-balance queries use `parsePgBigInt()` asserting `Number.isSafeInteger`.
2. **Whole-Integer Quantities (`INTEGER`):** Invoices and returns require `qty >= 1`; dual units (`minor` + optional `major` with `major_factor >= 2`) convert via `base_qty = qty * unit_factor`.
3. **Derived Non-Negative Balances + PostgreSQL Advisory Locks:**
   - Safe balances (`cash`, `wallet`, `card`), customer receivables, and supplier payables are **derived** from confirmed records (`cancelled_at IS NULL`).
   - Every balance-mutating transaction acquires a transaction-scoped advisory lock (`acquireAdvisoryLock(tx, key)` via `pg_advisory_xact_lock`) before validating balances and writing, preventing `READ COMMITTED` concurrent-write races.
4. **Atomic Stock Decrements & Serial Allocation:**
   - Conditional `UPDATE products SET stock_qty = stock_qty - $1 WHERE id = $2 AND tenant_id = $3 AND stock_qty >= $1`.
   - Atomic `UPDATE tenant_settings SET next_invoice_serial = next_invoice_serial + 1 WHERE tenant_id = $1 RETURNING next_invoice_serial` + `UNIQUE (tenant_id, invoice_no)`.
5. **Double-Submit Protection:** Financial `POST` endpoints support `Idempotency-Key` (scoped per `tenant_id`) to prevent duplicate writes on network retries.
6. **Per-Tenant Timezone:** Date validation (`todayInput`, `isFutureDate`) evaluates against the tenant's configured IANA timezone (default `Africa/Cairo`).
7. **Immutable Historical Snapshots:** `sale_items`, `purchase_items`, and return items snapshot product name, unit label/factor, unit price, and unit cost at creation time.
8. **Real Database-Enforced RLS:** Application queries connect as a least-privilege non-superuser role (`app_user`, `rolbypassrls = false`). Every tenant table has `ENABLE ROW LEVEL SECURITY`, `FORCE ROW LEVEL SECURITY`, and fail-closed `tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid`.

---

## 3. Phased Roadmap

- **Phase 0 — Monorepo & Neon Postgres Setup** ✅
- **Phase 1 — Clerk Auth/RBAC, Non-Bypass RLS, Onboarding & Upstash Rate Limiting** ✅
- **Phase 2 — Catalog, Parties, Safes, Concurrency Locks & Neon Object Storage** ✅
- **Phase 3 — Sales, Purchases, Returns, Resend Emails & 5-Equation Reconciliation** ✅
- **Phase 4 — POS Checkout UX, Cashier Shifts, Reports & Sentry Monitoring** ✅
- **Phase 5 — Production Deployment & Go-Live Checklist** (Configs, API Hardening & CI ✅ — awaiting live provider keys/hosting)

See [ROADMAP.md](ROADMAP.md) and [DEPLOYMENT.md](DEPLOYMENT.md) for the detailed checklists.
