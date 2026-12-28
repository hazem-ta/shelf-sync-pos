# خارطة الطريق وحالة التنفيذ (`my_docs/ROADMAP.md`)

> المرجع الموحّد لتقدم تطوير منصة **Shelf Sync POS** من التأسيس حتى الإطلاق الفعلي للمستخدمين.

---

## Phase 0 — Monorepo & Neon Postgres Setup ✅
- [x] إعداد `pnpm` workspaces (`packages/shared`, `apps/api`, `apps/web`)
- [x] دوال القروش الصحيحة، الكميات الصحيحة، والتطبيع العربي في `@shelf-sync/shared`
- [x] إعداد NestJS API + Swagger (`/docs`) + `/health`
- [x] إعداد Neon Lakebase Postgres + Drizzle ORM

## Phase 1 — Auth/RBAC, Non-Bypass RLS, Onboarding & Rate Limiting ✅
- [x] ربط Clerk Organizations وCustom POS RBAC (`owner`, `manager`, `cashier`)
- [x] تفعيل `FORCE ROW LEVEL SECURITY` عبر دور مقيد `app_user` (`rolbypassrls = false`)
- [x] معالج تهيئة المتجر (`/onboarding`) حسب نوع النشاط + صفحة الإعدادات (`/settings`)
- [x] تجهيز Upstash Redis Rate Limiting (`RateLimitGuard`)

## Phase 2 — Catalog, Parties, Safes, Locks & Neon Object Storage ✅
- [x] الفئات، الوحدات (صغرى/كبرى)، الأصناف، الباركود، والأرصدة الافتتاحية للمخزون
- [x] رفع صور الأصناف وشعار المتجر على Neon Object Storage (`pos-assets`)
- [x] العملاء والموردون، منع التكرار، الدفعات، وكشوف الحسابات
- [x] الخزن المشتقة (`cash`, `wallet`, `card`)، المصاريف، التحويلات، وحركات المالك
- [x] أقفال `pg_advisory_xact_lock` + `Idempotency-Key` لمنع التزامن والتكرار

## Phase 3 — Sales, Purchases, Returns, Resend Emails & 5-Equation Reconciliation ✅
- [x] جداول المبيعات والمشتريات والمرتجعات (8 جداول جديدة) مع `CHECK` constraints و`RLS` و`app_user` grants
- [x] عدادات الترقيم التسلسلي الذري (`INV-`, `PUR-`, `SRT-`, `PRT-`)
- [x] خصم المخزون الذري الشرطي وتحديث آخر تكلفة شراء وتثبيت لقطة التكلفة والسعر وقت البيع
- [x] مرتجعات البيع والتوريد (`invoice` و`account`) مع التوزيع النسبي للخصم والضريبة وتسوية الدين أولًا
- [x] تحديث المعادلات المحاسبية الخمس في `BalanceService` وإضافة `GET /reconciliation/summary`
- [x] دمج الفواتير والمرتجعات زمنيًا داخل كشوف حساب العملاء والموردين
- [x] وحدة البريد الإلكتروني `NotificationsModule` (Resend) لإرسال الفواتير وتنبيهات النواقص
- [x] واجهات `/sales` و`/purchases` مع الطباعة والمرتجعات وإرسال البريد
- [x] اختبارات مطابقة حية على Neon (`phase3-reconciliation.integration.spec.ts`)

## Phase 4 — POS Checkout UX, Cashier Shifts, Reports & Sentry Monitoring ✅
- [x] شاشة نقطة البيع السريعة (`/pos`) بالباركود والكيبورد (`F2`/`F9`) وتعليق السلة (Hold Cart) وإضافة عميل سريع
- [x] دعم إيصالات الطباعة الحرارية `80mm` وفواتير `A4` (`InvoicePrintSheet`)
- [x] ورديات الكاشير (`/shifts`): جدول `cashier_shifts` مع RLS وقفل فتح وردية واحدة، حساب النقد المتوقع، وتقرير Z-Report
- [x] تحديث الداشبورد (`/`) وصفحة التقارير (`/reports`) بمؤشرات حية (المبيعات، مجمل/صافي الربح، قيمة المخزون، النواقص، المطابقة الخمس، وإرسال تنبيه النواقص بالبريد)
- [x] ربط **Sentry** (`@sentry/nestjs` + `@sentry/react`) مع fallback آمن عند عدم ضبط DSN
- [x] اختبار تكامل حي على Neon (`phase4-shifts-reports.integration.spec.ts`)

## Phase 5 — Production Deployment & Go-Live Checklist ⏳ (Code & Config Ready)
- [x] تجهيز تأمين الخادم للإنتاج (`enableShutdownHooks`, ترويسات أمان HTTP، إيقاف Swagger `/docs` تلقائياً في الإنتاج عبر `ENABLE_SWAGGER`)
- [x] ملفات الاستضافة والحاويات: `Dockerfile`, `.dockerignore`, `render.yaml`, `apps/web/vercel.json`, `apps/web/public/_redirects`
- [x] إعداد GitHub Actions CI (`.github/workflows/ci.yml`: `typecheck`, `test`, `build`)
- [x] دليل الإطلاق الكامل (`my_docs/DEPLOYMENT.md`)
- [ ] تهيئة حساب **Clerk Production** (مفاتيح Live، دومين مخصص، والأدوار الثلاثة)
- [ ] تطبيق الهجرات وإنشاء دور `app_user` على فرع Neon `production` (يدوياً من [DEPLOYMENT.md](DEPLOYMENT.md))
- [ ] ربط حسابات الاستضافة (Render/Railway للخادم + Vercel/Cloudflare للواجهة) ومفاتيح Upstash / Resend / Sentry
- [ ] تنفيذ قائمة التحقق بعد الإطلاق (Post-Deploy Smoke Test)
