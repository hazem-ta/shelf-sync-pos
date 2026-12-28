# Developer Setup & Managed Services Guide

## 1. Prerequisites
- **Node.js 22+** and **pnpm 9+**
- **Neon CLI** (`npm i -g neon@latest`, authenticated via `neon login`)
- A free **Clerk** application (for live browser sign-in & organization switching)

## 2. Environment Variables (`.env.local`)
Copy `.env.example` or pull Neon variables directly with `neon env pull`:

| Variable | Used By | Notes |
| :--- | :--- | :--- |
| `DATABASE_URL` | `apps/api` | Pooled Neon connection string (`-pooler`) |
| `DATABASE_URL_APP_USER` | `apps/api` | Pooled Neon connection string for least-privilege `app_user` (enforces PostgreSQL RLS; preferred at runtime over `DATABASE_URL`) |
| `DATABASE_URL_UNPOOLED` | `apps/api` (`drizzle-kit`) | Direct (non-pooled) Neon connection string for schema migrations |
| `CLERK_SECRET_KEY` | `apps/api` | Verifies Clerk Bearer JWTs via `@clerk/backend` |
| `CLERK_PUBLISHABLE_KEY` | `apps/api` | Optional metadata reference |
| `VITE_CLERK_PUBLISHABLE_KEY` | `apps/web` | Enables `<ClerkProvider>`, `<SignIn />`, `<OrganizationSwitcher />`, `<UserButton />` |
| `UPSTASH_REDIS_REST_URL` / `TOKEN` | `apps/api` | Optional in local dev; enables distributed sliding-window rate limiting (`RateLimitGuard`) |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` / `AWS_ENDPOINT_URL_S3` / `AWS_REGION` | `apps/api` | Pulled automatically by `neon deploy` / `neon env pull` for the branch-scoped `"pos-assets"` Neon Object Storage bucket |
| `NEON_STORAGE_BUCKET` | `apps/api` | Defaults to `pos-assets` (declared in root `neon.ts`) |
| `RESEND_API_KEY` | `apps/api` | Optional in local dev; enables invoice receipt emails & low-stock alerts via Resend |
| `RESEND_FROM_EMAIL` | `apps/api` | Sender address for Resend (defaults to `Shelf Sync POS <onboarding@resend.dev>`) |
| `SENTRY_DSN` / `SENTRY_ENVIRONMENT` | `apps/api` | Optional in local dev; enables NestJS Sentry error monitoring |
| `VITE_SENTRY_DSN` | `apps/web` | Optional in local dev; enables React Sentry error monitoring & Arabic ErrorBoundary |

## 3. Neon Branch-First Development Workflow
```powershell
# Switch to or create a feature branch (pulls env vars into .env.local automatically)
neon checkout dev --create

# Create least-privilege non-bypass app_user role on a new branch
neon roles create --name app_user --access read_write --branch dev

# Provision/reconcile Neon Object Storage bucket (`pos-assets`) and pull AWS_* env vars
neon config plan
neon deploy

# Generate and apply Drizzle migrations (uses DATABASE_URL_UNPOOLED)
pnpm db:generate
pnpm db:migrate

# Run live Neon PostgreSQL RLS isolation & Phase 3 reconciliation tests
$env:RUN_DB_TESTS='1'; pnpm --filter @shelf-sync/api exec vitest run --no-file-parallelism
```

> **Note (Neon `dev` branch TTL):** Root `neon.ts` sets `ttl: "7d"` on new non-default branches. If `pnpm db:migrate` fails with password auth error (`28P01`), check `neon branches list`; if `dev` expired, recreate it with `neon checkout dev --create`, re-create `app_user` (`neon roles create --name app_user --access read_write --branch dev`), update `DATABASE_URL_APP_USER` in `.env.local`, and re-run `pnpm db:migrate`.

## 4. Clerk Organizations & Custom POS Roles Setup
In your Clerk Dashboard:
1. Enable **Organizations**.
2. Define custom organization roles matching `packages/shared/src/rbac.ts`:
   - `org:owner` (full POS & settings permissions)
   - `org:manager` (`pos:sell`, `catalog:read`, `catalog:manage`, `purchases:manage`, `returns:manage`, `parties:read`, `parties:manage`, `safes:expenses`, `reports:operational`)
   - `org:cashier` (`pos:sell`, `catalog:read`, `parties:read`)
3. Add `CLERK_SECRET_KEY` and `VITE_CLERK_PUBLISHABLE_KEY` to `.env.local`.

## 5. Common Commands
```powershell
pnpm install          # Install workspace dependencies
pnpm dev              # Start NestJS API (:4000) and Vite Web (:5173)
pnpm test             # Run unit tests across shared, api, web
pnpm typecheck        # TypeScript check across all packages
pnpm build            # Build shared -> api -> web
```
