# Shelf Sync — نظام نقاط البيع السحابي

منصة سحابية لإدارة المحلات ونقاط البيع بواجهة عربية كاملة (`RTL`)، تدعم حسابات الأفراد العادية (متجر سحابي مستقل لكل مستخدم) وكذلك المؤسسات، مع دقة محاسبية كاملة وعزل بيانات على مستوى قاعدة البيانات.

- **التطبيق المباشر:** https://shelf-sync-kappa.vercel.app
- **حالة الخادم (API):** https://shelf-sync-api-production.up.railway.app/health

![Shelf Sync Landing Page](assets/landing-page.png)

## المميزات الأساسية

- **نقطة بيع سريعة:** دعم قارئ الباركود، البحث الفوري، تعليق السلات، الدفع النقدي والآجل والجزئي، وطباعة فواتير حرارية `80mm` و`A4`.
- **مخزون ذري بوحدتين:** البيع بالوحدة الصغرى أو الكبرى (قطعة / كرتونة) مع خصم ذري يمنع أي بيع بالسالب.
- **العملاء والموردين:** كشوف حساب تفصيلية للآجل والتحصيلات والسدادات مع لقطات تاريخية ثابتة للأسعار والتكلفة في كل فاتورة.
- **الخزن والورديات:** فصل الكاش والمحفظة والبطاقات، تسجيل المصروفات، وتقرير إغلاق وردية يومي (`Z-Report`).
- **دقة محاسبية كاملة:** جميع المبالغ تُخزَّن بالقروش الصحيحة (`BIGINT`)، الأرصدة مشتقة من السجلات المؤكدة فقط، ومطابقة مخزون من 5 معادلات بصفر فروقات.

## التقنيات المستخدمة

| الطبقة | التقنية |
| :--- | :--- |
| **الواجهة الأمامية (`apps/web`)** | React 19 · Vite · TanStack Router & Query · Tailwind CSS · shadcn/ui (Vercel) |
| **الخادم الخلفي (`apps/api`)** | NestJS 11 · Drizzle ORM · Zod · Docker (Railway) |
| **قاعدة البيانات والتخزين** | Neon Lakebase PostgreSQL (`FORCE RLS` عبر `app_user`) · Neon Object Storage |
| **المصادقة والصلاحيات** | Clerk (`@clerk/react` Core 3 + `@clerk/backend`) |
| **الحزمة المشتركة (`packages/shared`)** | TypeScript · Zod Schemas · حسابات القروش والكميات الصحيحة |
| **خدمات مساندة (اختيارية)** | Upstash Redis · Resend · Sentry |

## هيكل المشروع

```text
shelf-sync-pos/
├── apps/
│   ├── api/            # NestJS REST API + Drizzle migrations + RLS
│   └── web/            # React + Vite Arabic RTL SPA & Landing Page
├── packages/
│   └── shared/         # Shared types, Zod schemas, money & qty math
├── assets/
│   └── landing-page.png
├── my_docs/            # Project specification, architecture & deployment docs
├── Dockerfile          # Production API container (Railway)
└── package.json
```

## التشغيل المحلي

```powershell
pnpm install
pnpm typecheck
pnpm test
pnpm build
pnpm dev
```

- الواجهة المحلية: `http://localhost:5173`
- الخادم المحلي: `http://localhost:4000/health`
- توثيق Swagger (في وضع التطوير): `http://localhost:4000/docs`

## التوثيق (`my_docs/`)

- [my_docs/README.md](my_docs/README.md) — فهرس التوثيق
- [my_docs/PROJECT_DOCS.md](my_docs/PROJECT_DOCS.md) — وثيقة المشروع والمعادلات المحاسبية الخمس
- [my_docs/ARCHITECTURE.md](my_docs/ARCHITECTURE.md) — البنية المعمارية والخدمات المُدارة
- [my_docs/ROADMAP.md](my_docs/ROADMAP.md) — خارطة الطريق
- [my_docs/DEPLOYMENT.md](my_docs/DEPLOYMENT.md) — دليل النشر الفعلي
- [my_docs/SETUP_AND_SERVICES.md](my_docs/SETUP_AND_SERVICES.md) — دليل الإعداد المحلي والخدمات
