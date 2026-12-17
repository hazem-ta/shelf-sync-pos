# Shelf Sync POS — منصة نقاط البيع السحابية (SaaS)

منصة سحابية متعددة المستأجرين (Multi-Tenant SaaS) لإدارة المحلات ونقاط البيع بواجهة عربية كاملة (`RTL`)، مبنية كـ TypeScript Monorepo باستخدام **NestJS** و**PostgreSQL (Neon / Supabase)** مع **Drizzle ORM + Row-Level Security** وواجهة **React + Vite + TanStack + Tailwind + shadcn/ui**.

## هيكل المشروع

- `apps/api`: واجهة برمجة التطبيقات (NestJS + Swagger + Drizzle ORM + PostgreSQL RLS).
- `apps/web`: تطبيق الويب السريع لنقطة البيع والإدارة (React + Vite + TanStack Router/Query + Tailwind CSS).
- `packages/shared`: دوال المحاسبة الدقيقة (القروش الصحيحة بدون كسور عشرية، الكميات الصحيحة، تطبيع الأسماء والأرقام العربية) ومخططات التحقق المشتركة (Zod).

## الثوابت المحاسبية والأمنية

- **الأموال بالقروش الصحيحة (`BIGINT`):** لا يُسمح باستخدام الأرقام العشرية (`float`) في الأسعار أو الفواتير أو الخزن.
- **الكميات أعداد صحيحة:** دعم وحدة صغرى وكبرى (`major_factor >= 2`) مع خصم مخزون ذري (`Atomic Conditional Update`).
- **عزل المستأجرين (RLS):** عزل كامل لبيانات كل متجر على مستوى قاعدة البيانات عبر `PostgreSQL Row-Level Security`.
- **أرصدة مشتقة غير سالبة:** حساب أرصدة الخزن والعملاء والموردين من السجلات المؤكدة فقط.
- **حماية الفواتير التاريخية:** حفظ نسخة ثابتة من بيانات الصنف والسعر والتكلفة داخل بنود الفاتورة وقت الإنشاء.

## التشغيل المحلي للمطور

1. المتطلبات: **Node.js 22+** و**pnpm 9+** و**Docker** (أو رابط قاعدة بيانات **Neon / Supabase**).
2. انسخ ملف البيئة:
   ```powershell
   Copy-Item .env.example .env
   ```
3. شغّل قاعدة البيانات المحلية (اختياري عند استخدام Docker):
   ```powershell
   docker compose up -d
   ```
4. ثبّت الحزم وشغّل الاختبارات والبناء:
   ```powershell
   pnpm install
   pnpm test
   pnpm build
   ```
5. شغّل الخادم والواجهة:
   ```powershell
   pnpm dev
   ```
   - الواجهة: `http://localhost:5173`
   - الـ API: `http://localhost:4000/health`
   - توثيق Swagger: `http://localhost:4000/docs`
