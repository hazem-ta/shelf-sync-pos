# Shelf Sync POS — منصة نقاط البيع السحابية (SaaS)

منصة سحابية متعددة المستأجرين (Multi-Tenant SaaS) لإدارة المحلات ونقاط البيع بواجهة عربية كاملة (`RTL`)، مبنية كـ TypeScript Monorepo باستخدام **NestJS** و**Neon Lakebase Postgres** مع **Drizzle ORM + Row-Level Security** و**Clerk (Auth & RBAC)** وواجهة **React + Vite + TanStack + Tailwind + shadcn/ui**.

![Shelf Sync POS Dashboard](assets/shelf-sync-pos.jpg)

## التوثيق (`my_docs/`)

- [my_docs/README.md](my_docs/README.md) — فهرس التوثيق
- [my_docs/PROJECT_DOCS.md](my_docs/PROJECT_DOCS.md) — وثيقة المشروع والنطاق والمعادلات المحاسبية الخمس
- [my_docs/ARCHITECTURE.md](my_docs/ARCHITECTURE.md) — البنية المعمارية والخدمات المُدارة وخارطة الطريق
- [my_docs/ROADMAP.md](my_docs/ROADMAP.md) — خارطة الطريق الموحّدة وحالة كل مرحلة حتى الإطلاق
- [my_docs/DEPLOYMENT.md](my_docs/DEPLOYMENT.md) — دليل النشر الفعلي على Neon `production` وRender وVercel/Cloudflare
- [my_docs/SETUP_AND_SERVICES.md](my_docs/SETUP_AND_SERVICES.md) — دليل التشغيل وإعداد Neon وClerk وUpstash وResend وSentry

## التشغيل السريع

```powershell
pnpm install
pnpm test
pnpm build
pnpm dev
```

- الواجهة: `http://localhost:5173`
- الخادم: `http://localhost:4000/health`
- توثيق Swagger: `http://localhost:4000/docs`
- اختبارات العزل والمطابقة المحاسبية الحية على Neon RLS (Phase 2 & 3):
  ```powershell
  $env:RUN_DB_TESTS='1'; pnpm --filter @shelf-sync/api exec vitest run --no-file-parallelism
  ```
