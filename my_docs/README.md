# Shelf Sync POS — Documentation Index (`my_docs/`)

All project specifications, architecture decisions, and service setup guides live here:

- [PROJECT_DOCS.md](PROJECT_DOCS.md) — Arabic Cloud SaaS POS product specification, in-scope/out-of-scope boundaries, RBAC roles, and the 5 source-of-truth financial equations.
- [ARCHITECTURE.md](ARCHITECTURE.md) — Locked-in v3 SaaS architecture, managed services stack (Clerk, Neon, Upstash, Resend, Sentry), PostgreSQL RLS & concurrency invariants, and phased roadmap.
- [ROADMAP.md](ROADMAP.md) — Unified execution roadmap covering Phase 0–4 (done) and Phase 5 (deployment configs & launch runbook).
- [DEPLOYMENT.md](DEPLOYMENT.md) — Production launch runbook for Neon `production`, Clerk Live, Render/Docker API, Vercel/Cloudflare Web, and post-deploy smoke tests.
- [SETUP_AND_SERVICES.md](SETUP_AND_SERVICES.md) — Developer setup, Neon branch-first workflow (`DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `DATABASE_URL_APP_USER`), Clerk Organizations & Custom Roles configuration, and environment variables reference.
