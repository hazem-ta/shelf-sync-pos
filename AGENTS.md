# AGENTS.md

Multi-tenant Cloud SaaS POS & shop-management platform (`shelf-sync-pos`). Arabic RTL UI (`dir="rtl"`, Tajawal font), TypeScript monorepo using `pnpm` workspaces.

## Read first

- `CLAUDE.md` — general working rules.
- `my_docs/ARCHITECTURE.md` & `my_docs/PROJECT_DOCS.md` — SaaS architecture, managed services stack, and product specification.
- `.agents/skills/business-domain-engineering/SKILL.md` — mandatory rules for money, quantities, balances, transactions, and reconciliation.
- `.agents/skills/saas-pos-architecture/SKILL.md` — Clerk Auth/RBAC, Neon RLS (`app_user`), and PostgreSQL concurrency conventions.

## Stack & Workspace Layout

- `packages/shared` (`@shelf-sync/shared`) — shared TypeScript + Zod schemas, enums, integer piastre money helpers, whole-integer quantity math, and Arabic phone/name/date helpers.
- `apps/api` (`@shelf-sync/api`) — NestJS REST API + Swagger (`/docs`), Drizzle ORM + Neon Lakebase Postgres (pooled `DATABASE_URL` for runtime, direct `DATABASE_URL_UNPOOLED` for migrations), Row-Level Security (`FORCE ROW LEVEL SECURITY` via `withTenant` + non-bypass `app_user` role).
- `apps/web` (`@shelf-sync/web`) — React + Vite + TanStack Router + TanStack Query + Tailwind CSS + shadcn/ui (Arabic RTL).
- **Managed Services:** Clerk (Auth, Organizations, Custom POS RBAC), Neon Object Storage (files/logos), Upstash Redis (rate limiting & caching), Resend (transactional email), Sentry (error monitoring).

## Build vs. Buy Rule

- **Prefer Established Managed Services:** Before planning or implementing any non-core infrastructure capability (auth, RBAC, storage, email, rate limiting, queues, monitoring, billing), search online for established production services that solve it and propose the best options before writing custom code.

## Commands

- `pnpm install` (Node >= 22, pnpm >= 9)
- `pnpm dev` (runs API on `:4000` and Web on `:5173` in parallel)
- `pnpm build` (builds `shared` -> `api` -> `web`)
- `pnpm test` (runs all workspace test suites)
- `pnpm typecheck` (typechecks all packages)
- `pnpm db:generate` / `pnpm db:migrate` (Drizzle PostgreSQL migrations)

## Financial & Domain Invariants (Strict)

- **Money:** Integer piastres (`BIGINT` in PostgreSQL, safe integers in JS/TS) via `@shelf-sync/shared`. Never store, compare, or accumulate floating-point numbers for money.
- **Quantities:** Strictly whole integers (`parseWholeQty`). Invoices and returns require `qty >= 1`; opening stock requires `>= 0`; dual-unit `major_factor >= 2`; `base_qty = qty * unit_factor`; `line_total = qty * unit_price`.
- **Tenant Isolation:** Every business table carries `tenant_id` and enforces PostgreSQL Row-Level Security (`app.current_tenant_id` set inside `withTenant(tenantId, fn)` transactions).
- **Derived Non-Negative Balances:** Never store mutable safe (`cash`, `wallet`, `card`) or party (customer/supplier) balances; derive them from confirmed records (`cancelled_at IS NULL`) and enforce non-negative checks inside transactions.
- **Atomic Stock Decrements:** Conditional `UPDATE` checking `stock_qty >= base_qty` inside the transaction; abort cleanly on insufficient stock.
- **Historical Snapshots:** Invoice and return line items snapshot product name, unit label/factor, unit price, and unit cost at creation time.
- **Security:** Never hardcode secrets in source; validate all inputs with Zod; keep `.env` gitignored.
