import { formatMoney } from '@shelf-sync/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  CheckCircle2,
  Database,
  Lock,
  RefreshCw,
  Scale,
  ShieldCheck,
  ShoppingCart,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { API_BASE_URL, fetchHealth } from '@/lib/api';

const SAMPLE_PIASTERS = 154250;

export function DashboardPage() {
  const healthQuery = useQuery({
    queryKey: ['health'],
    queryFn: fetchHealth,
    refetchInterval: 30000,
    retry: 1,
  });

  const isHealthy = healthQuery.isSuccess && healthQuery.data?.status === 'ok';
  const dbStatus = healthQuery.data?.database ?? healthQuery.data?.db;
  const formattedSample = formatMoney(SAMPLE_PIASTERS);

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-border bg-card p-6 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <Badge variant="secondary">Shelf Sync POS</Badge>
            <h2 className="text-2xl font-bold text-foreground sm:text-3xl">
              منصة نقاط البيع السحابية لإدارة المحلات
            </h2>
            <p className="max-w-2xl text-sm text-muted-foreground sm:text-base">
              بيئة عمل عربية سريعة لإدارة المبيعات والمشتريات والمخزون والخزن بدقة محاسبية كاملة
              وعزل بيانات لكل متجر.
            </p>
          </div>

          <Link to="/pos" className={buttonVariants({ size: 'lg' })}>
            <ShoppingCart className="h-5 w-5" />
            فتح نقطة البيع
          </Link>
        </div>
      </section>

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
    </div>
  );
}
