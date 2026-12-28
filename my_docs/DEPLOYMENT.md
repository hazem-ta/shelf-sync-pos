# دليل النشر والإطلاق الفعلي (`my_docs/DEPLOYMENT.md`)

هذا الدليل يشرح خطوات تشغيل **Shelf Sync POS** على الإنترنت لمستخدمين حقيقيين باستخدام الخدمات المُدارة المعتمدة.

---

## 1. إعداد Neon Lakebase Postgres (`production`)

> **ملاحظة أمان:** نفّذ هذه الأوامر يدوياً بعد المراجعة ولا تطبق تغييرات الإنتاج تلقائياً من فرع التطوير.

```powershell
# 1. إنشاء دور app_user المقيد (بدون BYPASSRLS) على فرع production
neon roles create --name app_user --access read_write --branch production

# 2. الحصول على روابط الاتصال (مجمّع لـ app_user + مباشر للهجرات)
neon connection-string production --role-name app_user --pooled
neon connection-string production --unpooled

# 3. نشر حاوية التخزين السحابي pos-assets على production
neon checkout production
neon deploy

# 4. تطبيق جميع الهجرات (0000 -> 0005) باستخدام DATABASE_URL_UNPOOLED
$env:DATABASE_URL_UNPOOLED="<production_unpooled_url>"
pnpm db:migrate
```

تأكد أن جميع الجداول الـ **22** تحمل `FORCE ROW LEVEL SECURITY` وأن `app_user` لا يملك `rolbypassrls`.

---

## 2. إعداد Clerk Production (الهوية والصلاحيات)

1. أنشئ **Production Instance** في لوحة تحكم Clerk واربط الدومين المخصص (مثال: `app.yourdomain.com`).
2. فعّل ميزة **Organizations** بحيث تمثل كل مؤسسة متجراً مستقلاً (`tenant`).
3. أنشئ الأدوار الثلاثة التالية مع مطابقة مفاتيح الصلاحيات في `packages/shared/src/rbac.ts`:
   - `org:owner`: جميع الصلاحيات (`pos:sell`, `catalog:read`, `catalog:manage`, `purchases:manage`, `returns:manage`, `parties:read`, `parties:manage`, `safes:expenses`, `safes:manage`, `reports:operational`, `reports:profit`, `settings:manage`)
   - `org:manager`: `pos:sell`, `catalog:read`, `catalog:manage`, `purchases:manage`, `returns:manage`, `parties:read`, `parties:manage`, `safes:expenses`, `reports:operational`
   - `org:cashier`: `pos:sell`, `catalog:read`, `parties:read`
4. انسخ مفاتيح Live:
   - `CLERK_SECRET_KEY` -> إلى خادم الـ API
   - `VITE_CLERK_PUBLISHABLE_KEY` -> إلى الواجهة الأمامية

---

## 3. رفع الخادم الخلفي (`apps/api`)

المستودع يحتوي على [Dockerfile](../Dockerfile) متعدد المراحل (Node 22 Alpine، مستخدم غير root، و`HEALTHCHECK` على `/health`) وملف [render.yaml](../render.yaml) جاهز للنشر.

### الخيار أ: Render (موصى به)
1. اختر **New → Blueprint** واربط المستودع — سيتم اكتشاف `render.yaml` تلقائياً.
2. اضبط المتغيرات ذات `sync: false`:
   - `WEB_ORIGIN`: رابط الواجهة (مثال: `https://app.yourdomain.com`)
   - `DATABASE_URL`, `DATABASE_URL_APP_USER`, `DATABASE_URL_UNPOOLED`
   - `CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY`
   - `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, `AWS_REGION`
   - (اختياري/موصى به) `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `SENTRY_DSN`
3. بعد الرفع تحقق من: `https://<api-domain>/health` -> يجب أن يعيد `{"status":"ok","db":"connected",...}`.

### الخيار ب: Railway / Fly.io
- استخدم نفس ملف `Dockerfile` في الجذر مع المنفذ `4000` وفحص الصحة `/health` ونفس متغيرات البيئة أعلاه.

> **إعداد أمان:** `ENABLE_SWAGGER` يكون `false` تلقائياً في `NODE_ENV=production` لحجب توثيق `/docs` عن العامة.

---

## 4. رفع الواجهة الأمامية (`apps/web`)

### الخيار أ: Vercel
1. اربط المستودع مع ضبط **Root Directory** = `apps/web` (أو Build Command من الجذر: `pnpm --filter @shelf-sync/shared build && pnpm --filter @shelf-sync/web build`).
2. ملف [apps/web/vercel.json](../apps/web/vercel.json) يضبط SPA rewrites وترويسات الأمان تلقائياً.
3. أضف متغيرات البيئة:
   - `VITE_API_URL=https://<api-domain>`
   - `VITE_CLERK_PUBLISHABLE_KEY=pk_live_...`
   - `VITE_SENTRY_DSN=...` (اختياري)

### الخيار ب: Cloudflare Pages / Netlify
- ملف [apps/web/public/_redirects](../apps/web/public/_redirects) مضاف بالفعل لتوجيه جميع المسارات إلى `/index.html`.
- استخدم **Output directory**: `dist`.

---

## 5. الخدمات المساندة (اختيارية ومربوطة بالكود)

- **Upstash Redis:** أنشئ قاعدة Redis وأضف `UPSTASH_REDIS_REST_URL` و`UPSTASH_REDIS_REST_TOKEN` لتفعيل تحديد معدل الطلبات الموزّع (`RateLimitGuard`).
- **Resend:** وثّق دومين الإرسال وأضف `RESEND_API_KEY` و`RESEND_FROM_EMAIL` لإرسال الفواتير وتنبيهات النواقص.
- **Sentry:** أنشئ مشروعين (Node/NestJS وReact) وأضف `SENTRY_DSN` و`VITE_SENTRY_DSN`.

---

## 6. قائمة التحقق بعد الإطلاق (Post-Deploy Smoke Test)

1. فتح `https://<api-domain>/health` والتأكد من `db: "connected"`.
2. فتح الواجهة والتسجيل بحساب جديد -> إنشاء Organization -> إكمال معالج `/onboarding`.
3. رفع شعار المتجر في `/settings` والتأكد من ظهوره عبر Neon Object Storage.
4. إضافة صنف برصيد افتتاحي وعميل ومورد وإيداع رصيد افتتاحي في خزنة الكاش.
5. فتح وردية في `/shifts` -> تنفيذ بيع نقدي وآجل من `/pos` -> تجربة طباعة `80mm` و`A4`.
6. عمل مرتجع جزئي من `/sales` والتأكد من تحديث المخزون وكشف حساب العميل.
7. إغلاق الوردية ومراجعة تقرير Z-Report.
8. فتح `/reports` والتأكد من شارة **"المطابقة المحاسبية للمخزون سليمة 100% (صفر فروقات)"**.
9. دعوة حساب كاشير من Clerk والتأكد من إخفاء أسعار التكلفة وتقارير الأرباح عنه.
