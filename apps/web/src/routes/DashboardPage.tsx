import { displayDate, formatMoney } from '@shelf-sync/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  Database,
  Lock,
  Receipt,
  RefreshCw,
  Scale,
  ShieldCheck,
  ShoppingCart,
  Wallet,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { API_BASE_URL, fetchDashboardSummary, fetchHealth } from '@/lib/api';
import { useTenantSession } from '@/lib/tenant-session';

const SAMPLE_PIASTERS = 154250;

export function DashboardPage() {
  const { clerkConfigured, isSignedIn, orgId, getToken, tenantContext, can } =
    useTenantSession();
  const sessionReady = Boolean(clerkConfigured && isSignedIn && orgId);
  const currencyLabel = tenantContext?.settings.currencyLabel || 'ج.م';

  const healthQuery = useQuery({
    queryKey: ['health'],
    queryFn: fetchHealth,
    retry: 1,
  });

  const dashboardQuery = useQuery({
    queryKey: ['dashboard-summary', orgId],
    queryFn: async () => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return fetchDashboardSummary(token);
    },
    enabled: sessionReady && Boolean(tenantContext) && can('pos:sell'),
    refetchInterval: 60_000,
  });

  const isHealthy = healthQuery.isSuccess && healthQuery.data?.status === 'ok';
  const dbStatus = healthQuery.data?.database ?? healthQuery.data?.db;
  const formattedSample = formatMoney(SAMPLE_PIASTERS);
  const dash = dashboardQuery.data;

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-border bg-card p-6 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">Shelf Sync POS</Badge>
              {dash?.activeShift ? (
                <Link to="/shifts">
                  <Badge variant="success" className="gap-1">
                    <Clock className="h-3 w-3" />
                    وردية مفتوحة
                  </Badge>
                </Link>
              ) : sessionReady ? (
                <Link to="/shifts">
                  <Badge variant="warning" className="gap-1">
                    <Clock className="h-3 w-3" />
                    لا توجد وردية مفتوحة
                  </Badge>
                </Link>
              ) : null}
            </div>
            <h2 className="text-2xl font-bold text-foreground sm:text-3xl">
              {tenantContext?.settings.shopName || 'منصة نقاط البيع السحابية لإدارة المحلات'}
            </h2>
            <p className="max-w-2xl text-sm text-muted-foreground sm:text-base">
              بيئة عمل عربية سريعة لإدارة المبيعات والمشتريات والمخزون والخزن بدقة محاسبية كاملة
              وعزل بيانات لكل متجر.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link to="/pos" className={buttonVariants({ size: 'lg' })}>
              <ShoppingCart className="h-5 w-5" />
              فتح نقطة البيع
            </Link>
            {sessionReady && can('reports:operational') ? (
              <Link to="/reports" className={buttonVariants({ size: 'lg', variant: 'outline' })}>
                <BarChart3 className="h-5 w-5" />
                التقارير
              </Link>
            ) : null}
          </div>
        </div>
      </section>

      {sessionReady && dashboardQuery.isError ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          تعذر تحميل ملخص لوحة التحكم:{' '}
          {dashboardQuery.error instanceof Error ? dashboardQuery.error.message : 'خطأ غير معروف'}
        </div>
      ) : null}

      {sessionReady && dash ? (
        <>
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center gap-1.5">
                  <Receipt className="h-4 w-4 text-primary" />
                  مبيعات اليوم ({dash.todaySalesCount})
                </CardDescription>
                <CardTitle className="text-2xl tabular-nums" dir="ltr">
                  {formatMoney(dash.todaySalesTotal, currencyLabel)}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                محصل: <strong dir="ltr">{formatMoney(dash.todayCollectedTotal, currencyLabel)}</strong>
                {' • '}
                آجل: <strong dir="ltr">{formatMoney(dash.todayCreditTotal, currencyLabel)}</strong>
              </CardContent>
            </Card>

            {dash.safeBalances ? (
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription className="flex items-center gap-1.5">
                    <Wallet className="h-4 w-4 text-primary" />
                    إجمالي الخزن
                  </CardDescription>
                  <CardTitle className="text-2xl tabular-nums" dir="ltr">
                    {formatMoney(dash.safeBalances.total, currencyLabel)}
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  كاش: <strong dir="ltr">{formatMoney(dash.safeBalances.cash, currencyLabel)}</strong>
                </CardContent>
              </Card>
            ) : null}

            {dash.todayNetProfit !== null ? (
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription className="flex items-center gap-1.5">
                    <Scale className="h-4 w-4 text-emerald-700" />
                    صافي ربح اليوم
                  </CardDescription>
                  <CardTitle className="text-2xl text-emerald-700 tabular-nums" dir="ltr">
                    {formatMoney(dash.todayNetProfit, currencyLabel)}
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  مجمل الربح: <strong dir="ltr">{formatMoney(dash.todayGrossProfit ?? 0, currencyLabel)}</strong>
                </CardContent>
              </Card>
            ) : null}

            <Card>
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                  نواقص المخزون
                </CardDescription>
                <CardTitle className="text-2xl tabular-nums">
                  {dash.lowStockCount}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                من إجمالي {dash.totalProductsCount} صنف نشط
              </CardContent>
            </Card>
          </section>

          {dash.recentSales.length > 0 ? (
            <Card className="overflow-hidden">
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <CardTitle className="text-base">أحدث فواتير البيع</CardTitle>
                <Link to="/sales" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
                  عرض الكل
                </Link>
              </CardHeader>
              <div className="overflow-x-auto">
                <table className="w-full text-right text-sm">
                  <thead className="border-b border-border bg-muted/50 text-xs font-bold">
                    <tr>
                      <th className="px-4 py-2.5">رقم الفاتورة</th>
                      <th className="px-4 py-2.5">التاريخ</th>
                      <th className="px-4 py-2.5">العميل</th>
                      <th className="px-4 py-2.5">الإجمالي</th>
                      <th className="px-4 py-2.5">المتبقي</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {dash.recentSales.map((inv) => (
                      <tr key={inv.id}>
                        <td className="px-4 py-2.5 font-bold tabular-nums" dir="ltr">{inv.invoiceNo}</td>
                        <td className="px-4 py-2.5 tabular-nums" dir="ltr">{displayDate(inv.date)}</td>
                        <td className="px-4 py-2.5">{inv.customerNameSnapshot || 'عميل نقدي'}</td>
                        <td className="px-4 py-2.5 font-bold tabular-nums" dir="ltr">{formatMoney(inv.total, currencyLabel)}</td>
                        <td className="px-4 py-2.5 tabular-nums text-amber-700" dir="ltr">{formatMoney(inv.remainingAmount, currencyLabel)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ) : null}
        </>
      ) : null}

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2">
              <Database className="h-5 w-5 text-primary" />
              حالة الاتصال بالخادم وقاعدة البيانات
            </CardTitle>
            <CardDescription dir="ltr" className="text-right">
              {API_BASE_URL}/health
            </CardDescription>
          </div>

          <div className="flex items-center gap-2">
            {healthQuery.isLoading ? (
              <Badge variant="warning">جاري الفحص...</Badge>
            ) : isHealthy ? (
              <Badge variant="success">
                <CheckCircle2 className="h-3.5 w-3.5" />
                متصل ويعمل
              </Badge>
            ) : (
              <Badge variant="destructive">
                <XCircle className="h-3.5 w-3.5" />
                تعذر الاتصال
              </Badge>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => healthQuery.refetch()}
              disabled={healthQuery.isFetching}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              تحديث
            </Button>
          </div>
        </CardHeader>

        <CardContent>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-border bg-muted/40 p-3.5">
              <p className="text-xs text-muted-foreground">حالة الـ API</p>
              <p className="mt-1 text-sm font-bold text-foreground">
                {healthQuery.isLoading
                  ? 'قيد الفحص'
                  : isHealthy
                    ? 'جاهز لاستقبال الطلبات'
                    : 'غير متاح حالياً'}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-muted/40 p-3.5">
              <p className="text-xs text-muted-foreground">قاعدة البيانات</p>
              <p className="mt-1 text-sm font-bold text-foreground">
                {dbStatus ? dbStatus : isHealthy ? 'متصلة' : 'غير محددة'}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-muted/40 p-3.5">
              <p className="text-xs text-muted-foreground">آخر فحص</p>
              <p className="mt-1 text-sm font-bold text-foreground" dir="ltr">
                {healthQuery.data?.timestamp
                  ? new Date(healthQuery.data.timestamp).toLocaleTimeString('en-GB')
                  : '—'}
              </p>
            </div>
          </div>

          {healthQuery.isError ? (
            <p className="mt-3 text-xs text-destructive">
              تأكد من تشغيل خادم API على المنفذ المحدد للتحقق من الاتصال الحي.
            </p>
          ) : null}
        </CardContent>
      </Card>

      {!sessionReady ? (
        <section className="space-y-3">
          <h3 className="text-lg font-bold text-foreground">الثوابت المعمارية والمحاسبية</h3>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Scale className="h-4 w-4 text-primary" />
                  الأموال بالقروش الصحيحة
                </CardTitle>
                <CardDescription>
                  تخزين وحساب كافة المبالغ كأعداد صحيحة بدون كسور عشرية (`BIGINT`).
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="rounded-lg bg-accent/60 p-3 text-sm">
                  <span className="text-muted-foreground">عينة تنسيق من الحزمة المشتركة: </span>
                  <span className="font-bold text-accent-foreground" dir="ltr">
                    {formattedSample}
                  </span>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <ShieldCheck className="h-4 w-4 text-primary" />
                  كميات صحيحة وخصم ذري
                </CardTitle>
                <CardDescription>
                  دعم الوحدات الصغرى والكبرى (`major_factor &gt;= 2`) مع التحقق الذري من المخزون
                  داخل نفس المعاملة.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <p className="text-xs text-muted-foreground">
                  يتم حفظ نسخة ثابتة من السعر والتكلفة واسم الصنف داخل بنود الفواتير لحماية السجلات
                  التاريخية.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Lock className="h-4 w-4 text-primary" />
                  عزل المستأجرين وأرصدة مشتقة
                </CardTitle>
                <CardDescription>
                  عزل كامل عبر `PostgreSQL RLS` واشتقاق أرصدة الخزن والعملاء والموردين من السجلات
                  المؤكدة فقط.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <p className="text-xs text-muted-foreground">
                  منع أي عملية تؤدي إلى رصيد سالب في الخزن أو تجاوز الكميات المتاحة للإرجاع.
                </p>
              </CardContent>
            </Card>
          </div>
        </section>
      ) : null}
    </div>
  );
}
