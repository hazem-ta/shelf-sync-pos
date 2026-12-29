import {
  DEFAULT_TIMEZONE,
  formatMoney,
  todayInputInTz,
} from '@shelf-sync/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  AlertTriangle,
  BarChart3,
  Building2,
  CheckCircle2,
  LogIn,
  Mail,
  Printer,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Modal } from '@/components/ui/modal';
import { fetchReportsOverview, sendLowStockAlert } from '@/lib/api';
import { useTenantSession } from '@/lib/tenant-session';

const INPUT_CLASS =
  'flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm';

function shiftDays(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

export function ReportsPage() {
  const { clerkConfigured, isSignedIn, orgId, getToken, tenantContext, isLoadingContext, can } =
    useTenantSession();

  const timezone = tenantContext?.settings.timezone || DEFAULT_TIMEZONE;
  const currencyLabel = tenantContext?.settings.currencyLabel || 'ج.م';
  const today = todayInputInTz(timezone);

  const [fromDate, setFromDate] = useState(`${today.slice(0, 7)}-01`);
  const [toDate, setToDate] = useState(today);
  const datesCustomizedRef = useRef(false);

  const [alertModalOpen, setAlertModalOpen] = useState(false);
  const [alertEmail, setAlertEmail] = useState('');
  const [alertStatus, setAlertStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!datesCustomizedRef.current) {
      setFromDate(`${today.slice(0, 7)}-01`);
      setToDate(today);
    }
  }, [today]);

  const canViewReports = can('reports:operational');
  const canManageCatalog = can('catalog:manage');
  const sessionReady = Boolean(clerkConfigured && isSignedIn && orgId);

  const overviewQuery = useQuery({
    queryKey: ['reports-overview', orgId, fromDate, toDate],
    queryFn: async () => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return fetchReportsOverview(token, { fromDate, toDate });
    },
    enabled: sessionReady && Boolean(tenantContext) && canViewReports && Boolean(fromDate && toDate),
  });

  const alertMutation = useMutation({
    mutationFn: async () => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return sendLowStockAlert(token, { to: alertEmail.trim() });
    },
    onSuccess: (res) => {
      if (res.sent) setAlertStatus('تم إرسال تنبيه النواقص بالبريد الإلكتروني.');
      else if (res.reason === 'unconfigured') setAlertStatus('خدمة Resend غير مهيأة في الخادم حالياً.');
      else if (res.reason === 'no_low_stock') setAlertStatus('لا توجد أصناف تحت حد التنبيه حالياً.');
      else setAlertStatus(`تعذر الإرسال: ${res.reason ?? 'خطأ غير معروف'}`);
    },
    onError: (err) => setAlertStatus(err instanceof Error ? err.message : 'تعذر الإرسال'),
  });

  if (!clerkConfigured || !isSignedIn || !orgId) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {!isSignedIn ? <LogIn className="h-5 w-5 text-primary" /> : <Building2 className="h-5 w-5 text-primary" />}
            التقارير والمطابقة المحاسبية
          </CardTitle>
          <CardDescription>سجّل الدخول واختر المتجر لعرض تقارير الأرباح والمخزون والمطابقة.</CardDescription>
        </CardHeader>
        <CardContent>
          <Link to={!isSignedIn ? '/sign-in' : '/onboarding'} className={buttonVariants({ size: 'sm', variant: 'outline' })}>
            {!isSignedIn ? 'تسجيل الدخول' : 'إعداد المتجر'}
          </Link>
        </CardContent>
      </Card>
    );
  }

  if (isLoadingContext && !tenantContext) {
    return <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">جاري التحميل...</CardContent></Card>;
  }

  if (tenantContext && !canViewReports) {
    return (
      <Card className="border-amber-200 bg-amber-50/40">
        <CardHeader>
          <CardTitle className="text-amber-900">صلاحية غير كافية</CardTitle>
          <CardDescription className="text-amber-800">لا تملك صلاحية عرض التقارير.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const data = overviewQuery.data;
  const mismatchCount = data?.reconciliation.inventoryMismatches.length ?? 0;

  return (
    <div className="space-y-6">
      <section className="no-print rounded-xl border border-border bg-card p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-accent-foreground">
              <BarChart3 className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-xl font-bold text-foreground sm:text-2xl">التقارير والمطابقة المحاسبية</h2>
              <p className="text-sm text-muted-foreground">ملخص المبيعات، الأرباح، تقييم المخزون، والتحقق من المعادلات الخمس.</p>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            طباعة
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={fromDate}
            onChange={(e) => {
              datesCustomizedRef.current = true;
              setFromDate(e.target.value);
            }}
            className="h-9 rounded-md border border-input bg-background px-3 text-sm"
          />
          <span className="text-sm text-muted-foreground">إلى</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => {
              datesCustomizedRef.current = true;
              setToDate(e.target.value);
            }}
            className="h-9 rounded-md border border-input bg-background px-3 text-sm"
          />
          <Button variant="outline" size="sm" onClick={() => { datesCustomizedRef.current = true; setFromDate(today); setToDate(today); }}>اليوم</Button>
          <Button variant="outline" size="sm" onClick={() => { datesCustomizedRef.current = true; setFromDate(shiftDays(today, -6)); setToDate(today); }}>آخر 7 أيام</Button>
          <Button variant="outline" size="sm" onClick={() => { datesCustomizedRef.current = true; setFromDate(`${today.slice(0, 7)}-01`); setToDate(today); }}>هذا الشهر</Button>
        </div>
      </section>

      <div className="print-only border-b border-border pb-3 text-center">
        <h2 className="text-lg font-bold">{tenantContext?.settings.shopName || 'Shelf Sync POS'}</h2>
        <p className="text-xs text-muted-foreground">
          تقرير الفترة من <span dir="ltr">{fromDate}</span> إلى <span dir="ltr">{toDate}</span>
        </p>
      </div>

      {overviewQuery.isLoading ? (
        <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">جاري حساب التقارير...</CardContent></Card>
      ) : overviewQuery.isError ? (
        <Card>
          <CardContent className="p-5">
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              تعذر تحميل التقارير:{' '}
              {overviewQuery.error instanceof Error ? overviewQuery.error.message : 'خطأ غير معروف'}
            </div>
          </CardContent>
        </Card>
      ) : !data ? null : (
        <>
          {/* 5-Equation Reconciliation Health Banner */}
          <Card className={mismatchCount === 0 ? 'border-emerald-200 bg-emerald-50/40' : 'border-red-200 bg-red-50/40'}>
            <CardContent className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {mismatchCount === 0 ? (
                  <CheckCircle2 className="h-5 w-5 text-emerald-700" />
                ) : (
                  <AlertTriangle className="h-5 w-5 text-red-700" />
                )}
                <div>
                  <p className="font-bold text-sm">
                    {mismatchCount === 0
                      ? 'المطابقة المحاسبية للمخزون سليمة 100% (صفر فروقات)'
                      : `تم رصد ${mismatchCount} فرق بين المخزون المسجل والمشتق`}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    إجمالي الخزن: <strong dir="ltr">{formatMoney(data.reconciliation.safeBalances.total, currencyLabel)}</strong>
                    {' • '}
                    مديونيات العملاء: <strong dir="ltr">{formatMoney(data.reconciliation.totalCustomerReceivables, currencyLabel)}</strong>
                    {' • '}
                    مستحقات الموردين: <strong dir="ltr">{formatMoney(data.reconciliation.totalSupplierPayables, currencyLabel)}</strong>
                  </p>
                </div>
              </div>
              <Badge variant={mismatchCount === 0 ? 'success' : 'destructive'}>
                {mismatchCount === 0 ? 'متطابق' : 'يتطلب مراجعة'}
              </Badge>
            </CardContent>
          </Card>

          {/* Profit & Loss Card (owners / reports:profit only) */}
          {data.reconciliation.profit ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">الأرباح والخسائر (مع فصل الضريبة)</CardTitle>
                <CardDescription>حركات المالك (إيداع/سحب) وضريبة القيمة المضافة المحصّلة لا تدخل في الربح أو المصروف.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div className="rounded-lg border border-border bg-muted/30 p-3.5">
                  <p className="text-xs text-muted-foreground">صافي إيراد المبيعات (قبل الضريبة)</p>
                  <p className="mt-1 text-lg font-bold tabular-nums" dir="ltr">{formatMoney(data.reconciliation.profit.netSalesRevenue, currencyLabel)}</p>
                </div>
                <div className="rounded-lg border border-border bg-muted/30 p-3.5">
                  <p className="text-xs text-muted-foreground">تكلفة البضاعة المباعة (COGS)</p>
                  <p className="mt-1 text-lg font-bold tabular-nums" dir="ltr">{formatMoney(data.reconciliation.profit.cogs, currencyLabel)}</p>
                </div>
                <div className="rounded-lg border border-primary/30 bg-accent/40 p-3.5">
                  <p className="text-xs text-accent-foreground">مجمل الربح</p>
                  <p className="mt-1 text-lg font-bold text-primary tabular-nums" dir="ltr">{formatMoney(data.reconciliation.profit.grossProfit, currencyLabel)}</p>
                </div>
                <div className="rounded-lg border border-border bg-muted/30 p-3.5">
                  <p className="text-xs text-muted-foreground">المصاريف التشغيلية</p>
                  <p className="mt-1 text-lg font-bold text-destructive tabular-nums" dir="ltr">{formatMoney(data.reconciliation.profit.operatingExpenses, currencyLabel)}</p>
                </div>
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3.5">
                  <p className="text-xs text-emerald-800">صافي الربح</p>
                  <p className="mt-1 text-lg font-bold text-emerald-900 tabular-nums" dir="ltr">{formatMoney(data.reconciliation.profit.netProfit, currencyLabel)}</p>
                </div>
                <div className="rounded-lg border border-border bg-muted/30 p-3.5">
                  <p className="text-xs text-muted-foreground">ضريبة القيمة المضافة (منفصلة)</p>
                  <p className="mt-1 text-lg font-bold tabular-nums" dir="ltr">{formatMoney(data.reconciliation.profit.taxCollected, currencyLabel)}</p>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {/* Sales Summary & Top Products */}
          <div className="grid gap-4 lg:grid-cols-12">
            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle className="text-base">ملخص المبيعات للفترة</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm tabular-nums">
                <div className="flex justify-between"><span>عدد الفواتير</span><strong>{data.salesSummary.invoicesCount}</strong></div>
                <div className="flex justify-between"><span>إجمالي المبيعات</span><strong dir="ltr">{formatMoney(data.salesSummary.grossSalesTotal, currencyLabel)}</strong></div>
                <div className="flex justify-between"><span>الخصومات</span><span dir="ltr">{formatMoney(data.salesSummary.discountsTotal, currencyLabel)}</span></div>
                <div className="flex justify-between"><span>المرتجعات ({data.salesSummary.returnsCount})</span><span dir="ltr">{formatMoney(data.salesSummary.returnsTotal, currencyLabel)}</span></div>
                <div className="flex justify-between border-t border-border pt-2"><span>صافي المحصل من المبيعات (كل الخزن)</span><strong dir="ltr" className="text-emerald-700">{formatMoney(data.salesSummary.netCollectedTotal, currencyLabel)}</strong></div>
                <div className="flex justify-between"><span>الآجل الجديد</span><strong dir="ltr" className="text-amber-700">{formatMoney(data.salesSummary.creditIssuedTotal, currencyLabel)}</strong></div>
              </CardContent>
            </Card>

            <Card className="lg:col-span-7 overflow-hidden">
              <CardHeader>
                <CardTitle className="text-base">أعلى 10 أصناف مبيعاً</CardTitle>
              </CardHeader>
              {data.topProducts.length === 0 ? (
                <CardContent className="py-8 text-center text-sm text-muted-foreground">لا توجد مبيعات في هذه الفترة.</CardContent>
              ) : (
                <div className="overflow-x-auto print:overflow-visible">
                  <table className="w-full text-right text-sm">
                    <thead className="border-b border-border bg-muted/50 text-xs font-bold">
                      <tr>
                        <th className="px-3 py-2">الصنف</th>
                        <th className="px-3 py-2">الكمية المباعة</th>
                        <th className="px-3 py-2">الإيراد</th>
                        {data.reconciliation.profit ? <th className="px-3 py-2">الربح الإجمالي</th> : null}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {data.topProducts.map((p) => (
                        <tr key={p.productId}>
                          <td className="px-3 py-2 font-medium">{p.productName}</td>
                          <td className="px-3 py-2 tabular-nums">{p.soldBaseQty} {p.minorUnitLabel}</td>
                          <td className="px-3 py-2 font-bold tabular-nums" dir="ltr">{formatMoney(p.revenue, currencyLabel)}</td>
                          {data.reconciliation.profit ? (
                            <td className="px-3 py-2 tabular-nums text-emerald-700" dir="ltr">
                              {p.grossProfit !== null ? formatMoney(p.grossProfit, currencyLabel) : '—'}
                            </td>
                          ) : null}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>

          {/* Inventory Valuation & Low Stock */}
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
              <div>
                <CardTitle className="text-base">تقييم المخزون والنواقص</CardTitle>
                <CardDescription>
                  {data.inventoryValuation.activeProductsCount} صنف نشط • {data.inventoryValuation.totalStockUnits} وحدة بالمخزون
                </CardDescription>
              </div>
              {canManageCatalog ? (
                <Button variant="outline" size="sm" className="no-print" onClick={() => { setAlertEmail(''); setAlertStatus(null); setAlertModalOpen(true); }}>
                  <Mail className="h-4 w-4" />
                  إرسال تنبيه النواقص بالبريد
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                {data.inventoryValuation.totalCostValue !== null ? (
                  <div className="rounded-lg border border-border bg-muted/30 p-3">
                    <p className="text-xs text-muted-foreground">قيمة المخزون بالتكلفة</p>
                    <p className="mt-1 text-lg font-bold tabular-nums" dir="ltr">{formatMoney(data.inventoryValuation.totalCostValue, currencyLabel)}</p>
                  </div>
                ) : null}
                <div className="rounded-lg border border-border bg-muted/30 p-3">
                  <p className="text-xs text-muted-foreground">قيمة المخزون بسعر البيع</p>
                  <p className="mt-1 text-lg font-bold tabular-nums" dir="ltr">{formatMoney(data.inventoryValuation.totalRetailValue, currencyLabel)}</p>
                </div>
                <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3">
                  <p className="text-xs text-amber-800">نواقص / أصناف بدون تكلفة</p>
                  <p className="mt-1 text-lg font-bold text-amber-900 tabular-nums">
                    {data.inventoryValuation.lowStockCount} / {data.inventoryValuation.zeroCostProductsCount}
                  </p>
                </div>
              </div>

              {data.inventoryValuation.lowStockProducts.length > 0 ? (
                <div className="overflow-x-auto print:overflow-visible rounded-lg border border-border">
                  <table className="w-full text-right text-sm">
                    <thead className="border-b border-border bg-amber-50/60 text-xs font-bold">
                      <tr>
                        <th className="px-3 py-2">الصنف</th>
                        <th className="px-3 py-2">الرصيد الحالي</th>
                        <th className="px-3 py-2">حد التنبيه</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {data.inventoryValuation.lowStockProducts.map((item) => (
                        <tr key={item.productId}>
                          <td className="px-3 py-2 font-medium">{item.productName}</td>
                          <td className="px-3 py-2 font-bold text-destructive tabular-nums">{item.stockQty} {item.minorUnitLabel}</td>
                          <td className="px-3 py-2 tabular-nums">{item.lowStockThreshold} {item.minorUnitLabel}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* Top Debtors / Creditors */}
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">أكبر مديونيات العملاء ({data.partiesSummary.customersWithBalanceCount})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {data.partiesSummary.topDebtors.length === 0 ? (
                  <p className="text-muted-foreground">لا توجد مديونيات قائمة.</p>
                ) : (
                  data.partiesSummary.topDebtors.map((d) => (
                    <div key={d.id} className="flex justify-between border-b border-border pb-1.5 last:border-0">
                      <span>{d.name}</span>
                      <strong dir="ltr" className="tabular-nums text-amber-800">{formatMoney(d.currentBalance, currencyLabel)}</strong>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">أكبر مستحقات الموردين ({data.partiesSummary.suppliersWithBalanceCount})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {data.partiesSummary.topCreditors.length === 0 ? (
                  <p className="text-muted-foreground">لا توجد مستحقات قائمة.</p>
                ) : (
                  data.partiesSummary.topCreditors.map((c) => (
                    <div key={c.id} className="flex justify-between border-b border-border pb-1.5 last:border-0">
                      <span>{c.name}</span>
                      <strong dir="ltr" className="tabular-nums text-amber-800">{formatMoney(c.currentBalance, currencyLabel)}</strong>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}

      <Modal
        open={alertModalOpen}
        onClose={() => setAlertModalOpen(false)}
        title="إرسال تنبيه نواقص المخزون بالبريد"
        maxWidth="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setAlertModalOpen(false)}>إغلاق</Button>
            <Button disabled={alertMutation.isPending || !alertEmail.trim()} onClick={() => alertMutation.mutate()}>
              {alertMutation.isPending ? 'جاري الإرسال...' : 'إرسال'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <input type="email" dir="ltr" value={alertEmail} onChange={(e) => setAlertEmail(e.target.value)} placeholder="owner@shop.com" className={INPUT_CLASS} />
          {alertStatus ? <p className="text-sm">{alertStatus}</p> : null}
        </div>
      </Modal>
    </div>
  );
}
