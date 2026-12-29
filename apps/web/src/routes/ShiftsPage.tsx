import {
  DEFAULT_TIMEZONE,
  formatMoney,
  moneyInput,
  parseMoney,
  type ShiftResponse,
} from '@shelf-sync/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  AlertCircle,
  Building2,
  Clock,
  Lock,
  LogIn,
  Play,
  Printer,
} from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Modal } from '@/components/ui/modal';
import { closeShift, fetchShifts, openShift } from '@/lib/api';
import { useTenantSession } from '@/lib/tenant-session';
import { cn } from '@/lib/utils';

const INPUT_CLASS =
  'flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function formatDateTime(iso: string | null, timeZone: string): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return new Date(iso).toLocaleString('en-GB', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
}

function varianceBadge(variance: number | null, currency: string) {
  if (variance === null) return <span>—</span>;
  if (variance === 0) return <Badge variant="success">مطابق</Badge>;
  if (variance > 0) {
    return (
      <Badge variant="default" className="gap-1">
        <span>زيادة</span>
        <span dir="ltr" className="tabular-nums">+{formatMoney(variance, currency)}</span>
      </Badge>
    );
  }
  return (
    <Badge variant="destructive" className="gap-1">
      <span>عجز</span>
      <span dir="ltr" className="tabular-nums">{formatMoney(variance, currency)}</span>
    </Badge>
  );
}

export function ShiftsPage() {
  const { clerkConfigured, isSignedIn, orgId, getToken, tenantContext, isLoadingContext, can } =
    useTenantSession();
  const queryClient = useQueryClient();

  const [openingFloatText, setOpeningFloatText] = useState('0');
  const [openNotes, setOpenNotes] = useState('');
  const [openError, setOpenError] = useState<string | null>(null);

  const [closingShift, setClosingShift] = useState<ShiftResponse | null>(null);
  const [countedCashText, setCountedCashText] = useState('');
  const [closingNotes, setClosingNotes] = useState('');
  const [closeError, setCloseError] = useState<string | null>(null);

  const [zReportShift, setZReportShift] = useState<ShiftResponse | null>(null);

  const timezone = tenantContext?.settings.timezone || DEFAULT_TIMEZONE;
  const currencyLabel = tenantContext?.settings.currencyLabel || 'ج.م';
  const userId = tenantContext?.user.id;
  const canSell = can('pos:sell');
  const canViewAllShifts = can('reports:operational');
  const sessionReady = Boolean(clerkConfigured && isSignedIn && orgId);

  const shiftsQuery = useQuery({
    queryKey: ['shifts', orgId],
    queryFn: async () => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return fetchShifts(token);
    },
    enabled: sessionReady && Boolean(tenantContext) && canSell,
  });

  const openMutation = useMutation({
    mutationFn: async (payload: { openingFloat: number; notes: string }) => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return openShift(token, payload);
    },
    onSuccess: async () => {
      setOpeningFloatText('0');
      setOpenNotes('');
      setOpenError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['shifts', orgId] }),
        queryClient.invalidateQueries({ queryKey: ['active-shift', orgId] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard-summary', orgId] }),
      ]);
    },
    onError: (err) => setOpenError(err instanceof Error ? err.message : 'تعذر فتح الوردية'),
  });

  const closeMutation = useMutation({
    mutationFn: async (payload: { shiftId: string; countedCash: number; closingNotes: string }) => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return closeShift(token, payload.shiftId, {
        countedCash: payload.countedCash,
        closingNotes: payload.closingNotes,
      });
    },
    onSuccess: async (closed) => {
      setClosingShift(null);
      setZReportShift(closed);
      setCloseError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['shifts', orgId] }),
        queryClient.invalidateQueries({ queryKey: ['active-shift', orgId] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard-summary', orgId] }),
      ]);
    },
    onError: (err) => setCloseError(err instanceof Error ? err.message : 'تعذر إغلاق الوردية'),
  });

  function handleOpenShift(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setOpenError(null);
    const parsed = parseMoney(openingFloatText || '0');
    if (parsed === null || parsed < 0) {
      setOpenError('يرجى إدخال قيمة عهدة افتتاحية صحيحة غير سالبة.');
      return;
    }
    openMutation.mutate({ openingFloat: parsed, notes: openNotes.trim() });
  }

  function handleCloseShift(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!closingShift) return;
    setCloseError(null);
    const counted = parseMoney(countedCashText);
    if (counted === null || counted < 0) {
      setCloseError('يرجى إدخال المبلغ الفعلي المعدود في الدرج.');
      return;
    }
    closeMutation.mutate({
      shiftId: closingShift.id,
      countedCash: counted,
      closingNotes: closingNotes.trim(),
    });
  }

  if (!clerkConfigured || !isSignedIn || !orgId) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {!isSignedIn ? <LogIn className="h-5 w-5 text-primary" /> : <Building2 className="h-5 w-5 text-primary" />}
            ورديات الكاشير
          </CardTitle>
          <CardDescription>سجّل الدخول واختر المتجر لإدارة الورديات وتقارير Z-Report.</CardDescription>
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

  if (tenantContext && !canSell) {
    return (
      <Card className="border-amber-200 bg-amber-50/40">
        <CardHeader>
          <CardTitle className="text-amber-900">صلاحية غير كافية</CardTitle>
          <CardDescription className="text-amber-800">لا تملك صلاحية الوصول إلى الورديات.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const shifts = shiftsQuery.data ?? [];
  const myActiveShift = shifts.find((s) => s.status === 'open' && (!userId || s.cashierUserId === userId));
  const previewCounted = parseMoney(countedCashText);
  const previewVariance =
    closingShift && previewCounted !== null ? previewCounted - closingShift.expectedCash : null;

  return (
    <div className="space-y-6">
      <section className="no-print rounded-xl border border-border bg-card p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-accent-foreground">
            <Clock className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-xl font-bold text-foreground sm:text-2xl">ورديات الكاشير (Z-Report)</h2>
            <p className="text-sm text-muted-foreground">
              فتح وإغلاق الورديات، حساب النقد المتوقع بالدرج، ومطابقة العجز والزيادة.
            </p>
          </div>
        </div>
      </section>

      {myActiveShift ? (
        <Card className="no-print border-emerald-200 bg-emerald-50/30">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
            <div>
              <CardTitle className="flex items-center gap-2 text-emerald-900">
                <Badge variant="success">وردية مفتوحة</Badge>
                <span className="text-sm font-normal text-emerald-800" dir="ltr">
                  {formatDateTime(myActiveShift.openedAt, timezone)}
                </span>
              </CardTitle>
              <CardDescription className="mt-1 text-emerald-800">
                العهدة الافتتاحية: <strong dir="ltr">{formatMoney(myActiveShift.openingFloat, currencyLabel)}</strong>
              </CardDescription>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setZReportShift(myActiveShift)}>
                <Printer className="h-4 w-4" />
                معاينة التقرير
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => {
                  setClosingShift(myActiveShift);
                  setCountedCashText(moneyInput(myActiveShift.expectedCash));
                  setClosingNotes('');
                  setCloseError(null);
                }}
              >
                <Lock className="h-4 w-4" />
                إغلاق الوردية
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-border bg-card p-3">
                <p className="text-xs text-muted-foreground">عدد الفواتير</p>
                <p className="mt-1 text-lg font-bold tabular-nums">{myActiveShift.salesCount}</p>
              </div>
              <div className="rounded-lg border border-border bg-card p-3">
                <p className="text-xs text-muted-foreground">إجمالي مبيعات الكاش</p>
                <p className="mt-1 text-lg font-bold tabular-nums" dir="ltr">
                  {formatMoney(myActiveShift.cashSalesTotal, currencyLabel)}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-card p-3">
                <p className="text-xs text-muted-foreground">المرتجعات والمصاريف (كاش)</p>
                <p className="mt-1 text-lg font-bold text-destructive tabular-nums" dir="ltr">
                  -{formatMoney(myActiveShift.cashReturnsTotal + myActiveShift.cashExpensesTotal, currencyLabel)}
                </p>
              </div>
              <div className="rounded-lg border border-primary/30 bg-accent/50 p-3">
                <p className="text-xs font-medium text-accent-foreground">النقد المتوقع بالدرج</p>
                <p className="mt-1 text-lg font-bold text-primary tabular-nums" dir="ltr">
                  {formatMoney(myActiveShift.expectedCash, currencyLabel)}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card className="no-print">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Play className="h-4 w-4 text-primary" />
              فتح وردية جديدة
            </CardTitle>
            <CardDescription>أدخل قيمة العهدة النقدية الموجودة بالدرج عند بدء الوردية.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleOpenShift} className="grid gap-3 sm:grid-cols-3 items-end">
              {openError ? (
                <div className="sm:col-span-3 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">
                  <AlertCircle className="h-4 w-4" />
                  {openError}
                </div>
              ) : null}
              <div className="space-y-1">
                <label className="text-xs font-medium">العهدة الافتتاحية ({currencyLabel})</label>
                <input
                  type="text"
                  dir="ltr"
                  value={openingFloatText}
                  onChange={(e) => setOpeningFloatText(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">ملاحظات (اختياري)</label>
                <input
                  type="text"
                  value={openNotes}
                  onChange={(e) => setOpenNotes(e.target.value)}
                  placeholder="مثال: وردية الصباح"
                  className={INPUT_CLASS}
                />
              </div>
              <Button type="submit" disabled={openMutation.isPending}>
                <Play className="h-4 w-4" />
                {openMutation.isPending ? 'جاري الفتح...' : 'فتح الوردية'}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <Card className="no-print overflow-hidden">
        <CardHeader>
          <CardTitle className="text-base">سجل الورديات</CardTitle>
        </CardHeader>
        {shiftsQuery.isLoading ? (
          <CardContent className="py-10 text-center text-sm text-muted-foreground">جاري التحميل...</CardContent>
        ) : shiftsQuery.isError ? (
          <CardContent className="p-5">
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>
                تعذر تحميل سجل الورديات:{' '}
                {shiftsQuery.error instanceof Error ? shiftsQuery.error.message : 'خطأ غير معروف'}
              </span>
            </div>
          </CardContent>
        ) : shifts.length === 0 ? (
          <CardContent className="py-10 text-center text-sm text-muted-foreground">لا توجد ورديات مسجلة بعد.</CardContent>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs font-bold text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">الحالة</th>
                  {canViewAllShifts ? <th className="px-4 py-3">الكاشير</th> : null}
                  <th className="px-4 py-3">وقت الفتح</th>
                  <th className="px-4 py-3">وقت الإغلاق</th>
                  <th className="px-4 py-3">الفواتير</th>
                  <th className="px-4 py-3">المتوقع</th>
                  <th className="px-4 py-3">المعدود</th>
                  <th className="px-4 py-3">الفرق</th>
                  <th className="px-4 py-3 text-left">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {shifts.map((shift) => (
                  <tr key={shift.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <Badge variant={shift.status === 'open' ? 'success' : 'secondary'}>
                        {shift.status === 'open' ? 'مفتوحة' : 'مغلقة'}
                      </Badge>
                    </td>
                    {canViewAllShifts ? (
                      <td className="px-4 py-3 text-xs">
                        {userId && shift.cashierUserId === userId
                          ? 'أنت'
                          : <span dir="ltr" className="font-mono text-muted-foreground">{shift.cashierUserId.slice(-8)}</span>}
                      </td>
                    ) : null}
                    <td className="px-4 py-3 text-xs tabular-nums" dir="ltr">{formatDateTime(shift.openedAt, timezone)}</td>
                    <td className="px-4 py-3 text-xs tabular-nums" dir="ltr">{formatDateTime(shift.closedAt, timezone)}</td>
                    <td className="px-4 py-3 tabular-nums">{shift.salesCount}</td>
                    <td className="px-4 py-3 font-bold tabular-nums" dir="ltr">{formatMoney(shift.expectedCash, currencyLabel)}</td>
                    <td className="px-4 py-3 tabular-nums" dir="ltr">
                      {shift.countedCash !== null ? formatMoney(shift.countedCash, currencyLabel) : '—'}
                    </td>
                    <td className="px-4 py-3">{varianceBadge(shift.varianceAmount, currencyLabel)}</td>
                    <td className="px-4 py-3 text-left">
                      <div className="flex justify-end gap-1.5">
                        <Button variant="outline" size="sm" onClick={() => setZReportShift(shift)}>
                          <Printer className="h-3.5 w-3.5" />
                          Z-Report
                        </Button>
                        {shift.status === 'open' ? (
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() => {
                              setClosingShift(shift);
                              setCountedCashText(moneyInput(shift.expectedCash));
                              setClosingNotes('');
                              setCloseError(null);
                            }}
                          >
                            إغلاق
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Close Shift Modal */}
      <Modal
        open={Boolean(closingShift)}
        onClose={() => !closeMutation.isPending && setClosingShift(null)}
        title="إغلاق الوردية ومطابقة الدرج"
        maxWidth="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setClosingShift(null)}>تراجع</Button>
            <Button type="submit" form="close-shift-form" variant="destructive" disabled={closeMutation.isPending}>
              {closeMutation.isPending ? 'جاري الإغلاق...' : 'تأكيد الإغلاق'}
            </Button>
          </>
        }
      >
        <form id="close-shift-form" onSubmit={handleCloseShift} className="space-y-4">
          {closeError ? (
            <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">{closeError}</div>
          ) : null}
          <div className="rounded-lg bg-muted/50 p-3 text-sm flex justify-between">
            <span>النقد المتوقع بالدرج</span>
            <strong dir="ltr">{formatMoney(closingShift?.expectedCash ?? 0, currencyLabel)}</strong>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">النقد الفعلي المعدود بالدرج ({currencyLabel})</label>
            <input
              type="text"
              dir="ltr"
              value={countedCashText}
              onChange={(e) => setCountedCashText(e.target.value)}
              className={INPUT_CLASS}
              required
            />
          </div>
          {previewVariance !== null ? (
            <div
              className={cn(
                'rounded-lg p-3 text-sm font-bold flex justify-between',
                previewVariance === 0
                  ? 'bg-emerald-50 text-emerald-900'
                  : previewVariance > 0
                    ? 'bg-blue-50 text-blue-900'
                    : 'bg-red-50 text-red-900',
              )}
            >
              <span>الفرق المتوقع</span>
              <span dir="ltr">{formatMoney(previewVariance, currencyLabel)}</span>
            </div>
          ) : null}
          <input
            type="text"
            value={closingNotes}
            onChange={(e) => setClosingNotes(e.target.value)}
            placeholder="ملاحظات الإغلاق (اختياري)"
            className={INPUT_CLASS}
          />
        </form>
      </Modal>

      {/* Z-Report Print Modal */}
      <Modal
        open={Boolean(zReportShift)}
        onClose={() => setZReportShift(null)}
        title="تقرير إغلاق الوردية (Z-Report)"
        maxWidth="lg"
        hideChromeOnPrint
        footer={
          <div className="no-print flex gap-2">
            <Button onClick={() => window.print()}>
              <Printer className="h-4 w-4" />
              طباعة التقرير
            </Button>
            <Button variant="outline" onClick={() => setZReportShift(null)}>إغلاق</Button>
          </div>
        }
      >
        {zReportShift ? (
          <div className="print-thermal-80mm space-y-3 text-sm">
            <div className="text-center border-b border-dashed border-border pb-2">
              <h3 className="font-bold text-base">{tenantContext?.settings.shopName || 'Shelf Sync POS'}</h3>
              <p className="text-xs text-muted-foreground">ملخص حركة وردية الكاشير</p>
              <p className="text-xs tabular-nums" dir="ltr">
                {formatDateTime(zReportShift.openedAt, timezone)} → {zReportShift.closedAt ? formatDateTime(zReportShift.closedAt, timezone) : 'مفتوحة الآن'}
              </p>
            </div>
            <div className="space-y-1.5 tabular-nums">
              <div className="flex justify-between"><span>عدد الفواتير</span><strong>{zReportShift.salesCount}</strong></div>
              <div className="flex justify-between"><span>إجمالي المبيعات</span><strong dir="ltr">{formatMoney(zReportShift.salesTotal, currencyLabel)}</strong></div>
              <div className="flex justify-between"><span>مبيعات كاش</span><span dir="ltr">{formatMoney(zReportShift.cashSalesTotal, currencyLabel)}</span></div>
              <div className="flex justify-between"><span>مبيعات محفظة</span><span dir="ltr">{formatMoney(zReportShift.walletSalesTotal, currencyLabel)}</span></div>
              <div className="flex justify-between"><span>مبيعات بطاقة</span><span dir="ltr">{formatMoney(zReportShift.cardSalesTotal, currencyLabel)}</span></div>
              <div className="flex justify-between"><span>مبيعات آجل</span><span dir="ltr">{formatMoney(zReportShift.creditSalesTotal, currencyLabel)}</span></div>
              <div className="border-t border-dashed border-border pt-1.5 flex justify-between"><span>العهدة الافتتاحية</span><span dir="ltr">{formatMoney(zReportShift.openingFloat, currencyLabel)}</span></div>
              <div className="flex justify-between"><span>تحصيلات عملاء (كاش)</span><span dir="ltr">+{formatMoney(zReportShift.cashCustomerPaymentsTotal, currencyLabel)}</span></div>
              <div className="flex justify-between"><span>مرتجعات بيع (كاش)</span><span dir="ltr">-{formatMoney(zReportShift.cashReturnsTotal, currencyLabel)}</span></div>
              <div className="flex justify-between"><span>مصاريف (كاش)</span><span dir="ltr">-{formatMoney(zReportShift.cashExpensesTotal, currencyLabel)}</span></div>
              <div className="border-t border-border pt-1.5 flex justify-between font-bold text-base"><span>المتوقع بالدرج</span><span dir="ltr">{formatMoney(zReportShift.expectedCash, currencyLabel)}</span></div>
              {zReportShift.countedCash !== null ? (
                <>
                  <div className="flex justify-between font-bold"><span>المعدود فعلياً</span><span dir="ltr">{formatMoney(zReportShift.countedCash, currencyLabel)}</span></div>
                  <div className="flex justify-between font-bold"><span>الفرق (عجز/زيادة)</span><span dir="ltr">{formatMoney(zReportShift.varianceAmount ?? 0, currencyLabel)}</span></div>
                </>
              ) : null}
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
