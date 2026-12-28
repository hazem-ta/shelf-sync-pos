import {
  computeTaxAmount,
  DEFAULT_TIMEZONE,
  displayDate,
  formatMoney,
  moneyInput,
  parseMoney,
  parseWholeQty,
  type PaymentStatusFilter,
  type ProductResponse,
  type SafeType,
  type SaleDetailResponse,
  type SaleResponse,
  type SaleReturnResponse,
  todayInputInTz,
  type UnitType,
} from '@shelf-sync/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  AlertCircle,
  Ban,
  Building2,
  Eye,
  LogIn,
  Mail,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { type FormEvent, useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Modal } from '@/components/ui/modal';
import {
  cancelSale,
  cancelSaleReturn,
  createIdempotencyKey,
  createSale,
  createSaleReturn,
  fetchCustomers,
  fetchProducts,
  fetchSaleDetail,
  fetchSaleReturns,
  fetchSales,
  sendSaleInvoiceEmail,
} from '@/lib/api';
import { useTenantSession } from '@/lib/tenant-session';
import { cn } from '@/lib/utils';

const INPUT_CLASS =
  'flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

const SAFE_LABELS: Record<SafeType, string> = {
  cash: 'خزنة الكاش',
  wallet: 'المحافظ الإلكترونية',
  card: 'خزنة البطاقات',
};

interface DraftSaleLine {
  productId: string;
  unitType: UnitType;
  qtyText: string;
  unitPriceText: string;
}

function ErrorAlert({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
      <span>{message}</span>
    </div>
  );
}

function statusBadgeForInvoice(row: {
  cancelledAt: string | null;
  paidTotal: number;
  remainingAmount: number;
}) {
  if (row.cancelledAt) return <Badge variant="destructive">ملغاة</Badge>;
  if (row.remainingAmount === 0) return <Badge variant="success">مدفوعة</Badge>;
  if (row.paidTotal > 0) return <Badge variant="warning">جزئية</Badge>;
  return <Badge variant="outline">آجل</Badge>;
}

export function SalesPage() {
  const { clerkConfigured, isSignedIn, orgId, getToken, tenantContext, isLoadingContext, can } =
    useTenantSession();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<'invoices' | 'returns'>('invoices');
  const [search, setSearch] = useState('');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatusFilter>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [includeCancelled, setIncludeCancelled] = useState(false);

  // New Sale Modal
  const [newSaleOpen, setNewSaleOpen] = useState(false);
  const [saleCustomerId, setSaleCustomerId] = useState('');
  const [saleDate, setSaleDate] = useState('');
  const [saleLines, setSaleLines] = useState<DraftSaleLine[]>([
    { productId: '', unitType: 'minor', qtyText: '1', unitPriceText: '' },
  ]);
  const [saleDiscountText, setSaleDiscountText] = useState('0');
  const [salePaidCashText, setSalePaidCashText] = useState('0');
  const [salePaidWalletText, setSalePaidWalletText] = useState('0');
  const [salePaidCardText, setSalePaidCardText] = useState('0');
  const [saleNotes, setSaleNotes] = useState('');
  const [saleFormError, setSaleFormError] = useState<string | null>(null);

  // Sale Detail Modal
  const [selectedSaleId, setSelectedSaleId] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Invoice Return Modal
  const [returningSale, setReturningSale] = useState<SaleDetailResponse | null>(null);
  const [returnQtyMap, setReturnQtyMap] = useState<Record<string, string>>({});
  const [returnDate, setReturnDate] = useState('');
  const [returnSafeType, setReturnSafeType] = useState<SafeType>('cash');
  const [returnNotes, setReturnNotes] = useState('');
  const [returnError, setReturnError] = useState<string | null>(null);

  // Account Return Modal
  const [accountReturnOpen, setAccountReturnOpen] = useState(false);
  const [accCustomerId, setAccCustomerId] = useState('');
  const [accLines, setAccLines] = useState<DraftSaleLine[]>([
    { productId: '', unitType: 'minor', qtyText: '1', unitPriceText: '' },
  ]);
  const [accDate, setAccDate] = useState('');
  const [accSafeType, setAccSafeType] = useState<SafeType>('cash');
  const [accNotes, setAccNotes] = useState('');
  const [accError, setAccError] = useState<string | null>(null);

  // Email Modal
  const [emailModalSaleId, setEmailModalSaleId] = useState<string | null>(null);
  const [emailTo, setEmailTo] = useState('');
  const [emailStatus, setEmailStatus] = useState<string | null>(null);

  // Cancel Modal
  const [cancelTarget, setCancelTarget] = useState<
    { kind: 'sale' | 'return'; id: string; label: string } | null
  >(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState<string | null>(null);

  const timezone = tenantContext?.settings.timezone || DEFAULT_TIMEZONE;
  const currencyLabel = tenantContext?.settings.currencyLabel || 'ج.م';
  const taxEnabled = Boolean(tenantContext?.settings.taxEnabled);
  const taxRateBps = tenantContext?.settings.taxRateBps ?? 0;
  const cardSafeEnabled = Boolean(tenantContext?.settings.cardSafeEnabled);
  const canSell = can('pos:sell');
  const canManageReturns = can('returns:manage');
  const sessionReady = Boolean(clerkConfigured && isSignedIn && orgId);

  const availableSafes = useMemo<SafeType[]>(
    () => (cardSafeEnabled ? ['cash', 'wallet', 'card'] : ['cash', 'wallet']),
    [cardSafeEnabled],
  );

  const salesQuery = useQuery({
    queryKey: ['sales', orgId, { search, paymentStatus, fromDate, toDate, includeCancelled }],
    queryFn: async () => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return fetchSales(token, {
        search: search.trim() || undefined,
        paymentStatus,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        includeCancelled,
      });
    },
    enabled: sessionReady && (!tenantContext || canSell),
  });

  const returnsQuery = useQuery({
    queryKey: ['sale-returns', orgId, { fromDate, toDate, includeCancelled }],
    queryFn: async () => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return fetchSaleReturns(token, {
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        includeCancelled,
      });
    },
    enabled: sessionReady && canManageReturns && tab === 'returns',
  });

  const productsQuery = useQuery({
    queryKey: ['catalog', 'products', orgId, 'active-picker'],
    queryFn: async () => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return fetchProducts(token);
    },
    enabled: sessionReady && (newSaleOpen || accountReturnOpen),
  });

  const customersQuery = useQuery({
    queryKey: ['parties', 'customer', orgId, 'picker'],
    queryFn: async () => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return fetchCustomers(token);
    },
    enabled: sessionReady && (newSaleOpen || accountReturnOpen),
  });

  const saleDetailQuery = useQuery({
    queryKey: ['sale-detail', orgId, selectedSaleId],
    queryFn: async () => {
      const token = await getToken();
      if (!token || !selectedSaleId) throw new Error('تعذر تحميل الفاتورة');
      return fetchSaleDetail(token, selectedSaleId);
    },
    enabled: sessionReady && Boolean(selectedSaleId),
  });

  const productMap = useMemo(() => {
    const map = new Map<string, ProductResponse>();
    for (const p of productsQuery.data ?? []) map.set(p.id, p);
    return map;
  }, [productsQuery.data]);

  async function invalidateAll() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['sales', orgId] }),
      queryClient.invalidateQueries({ queryKey: ['sale-returns', orgId] }),
      queryClient.invalidateQueries({ queryKey: ['sale-detail', orgId] }),
      queryClient.invalidateQueries({ queryKey: ['catalog', 'products', orgId] }),
      queryClient.invalidateQueries({ queryKey: ['parties', 'customer', orgId] }),
      queryClient.invalidateQueries({ queryKey: ['party-statement', 'customer', orgId] }),
      queryClient.invalidateQueries({ queryKey: ['safes-summary', orgId] }),
    ]);
  }

  const draftTotals = useMemo(() => {
    let subtotal = 0;
    for (const line of saleLines) {
      const qty = parseWholeQty(line.qtyText, { min: 1 }) ?? 0;
      const price = parseMoney(line.unitPriceText) ?? 0;
      subtotal += qty * price;
    }
    const discount = parseMoney(saleDiscountText || '0') ?? 0;
    const taxable = Math.max(0, subtotal - discount);
    const tax = taxEnabled ? computeTaxAmount(taxable, taxRateBps) : 0;
    const total = taxable + tax;
    const paid =
      (parseMoney(salePaidCashText || '0') ?? 0) +
      (parseMoney(salePaidWalletText || '0') ?? 0) +
      (parseMoney(salePaidCardText || '0') ?? 0);
    return { subtotal, discount, tax, total, paid, remaining: total - paid };
  }, [
    saleLines,
    saleDiscountText,
    salePaidCashText,
    salePaidWalletText,
    salePaidCardText,
    taxEnabled,
    taxRateBps,
  ]);

  const createSaleMutation = useMutation({
    mutationFn: async (payload: Parameters<typeof createSale>[1]) => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return createSale(token, payload, createIdempotencyKey());
    },
    onSuccess: async (created) => {
      await invalidateAll();
      setNewSaleOpen(false);
      setSaleFormError(null);
      setSelectedSaleId(created.id);
    },
    onError: (err) => {
      setSaleFormError(err instanceof Error ? err.message : 'تعذر حفظ الفاتورة');
    },
  });

  const createReturnMutation = useMutation({
    mutationFn: async (payload: Parameters<typeof createSaleReturn>[1]) => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return createSaleReturn(token, payload, createIdempotencyKey());
    },
    onSuccess: async () => {
      await invalidateAll();
      setReturningSale(null);
      setAccountReturnOpen(false);
      setReturnError(null);
      setAccError(null);
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'تعذر تسجيل المرتجع';
      if (returningSale) setReturnError(msg);
      else setAccError(msg);
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async (target: { kind: 'sale' | 'return'; id: string; reason: string }) => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      if (target.kind === 'sale') {
        return cancelSale(token, target.id, { reason: target.reason });
      }
      return cancelSaleReturn(token, target.id, { reason: target.reason });
    },
    onSuccess: async () => {
      await invalidateAll();
      setCancelTarget(null);
      setCancelReason('');
      setCancelError(null);
    },
    onError: (err) => {
      setCancelError(err instanceof Error ? err.message : 'تعذر الإلغاء');
    },
  });

  const emailMutation = useMutation({
    mutationFn: async (payload: { id: string; to: string }) => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return sendSaleInvoiceEmail(token, payload.id, { to: payload.to });
    },
    onSuccess: (res) => {
      if (res.sent) {
        setEmailStatus('تم إرسال الفاتورة بالبريد الإلكتروني بنجاح.');
      } else if (res.reason === 'unconfigured') {
        setEmailStatus('خدمة البريد (Resend) غير مهيأة حالياً في الخادم.');
      } else {
        setEmailStatus(`تعذر الإرسال: ${res.reason ?? 'خطأ غير معروف'}`);
      }
    },
    onError: (err) => {
      setEmailStatus(err instanceof Error ? err.message : 'تعذر إرسال البريد');
    },
  });

  function openNewSaleModal() {
    setSaleCustomerId('');
    setSaleDate(todayInputInTz(timezone));
    setSaleLines([{ productId: '', unitType: 'minor', qtyText: '1', unitPriceText: '' }]);
    setSaleDiscountText('0');
    setSalePaidCashText('0');
    setSalePaidWalletText('0');
    setSalePaidCardText('0');
    setSaleNotes('');
    setSaleFormError(null);
    setNewSaleOpen(true);
  }

  function updateDraftLine(
    setter: typeof setSaleLines,
    idx: number,
    patch: Partial<DraftSaleLine>,
  ) {
    setter((prev) =>
      prev.map((line, i) => {
        if (i !== idx) return line;
        const next = { ...line, ...patch };
        if (patch.productId !== undefined || patch.unitType !== undefined) {
          const prod = productMap.get(next.productId);
          if (prod) {
            if (next.unitType === 'major' && prod.majorUnitLabel && prod.majorFactor) {
              const price = prod.majorSellPrice ?? prod.minorSellPrice * prod.majorFactor;
              next.unitPriceText = moneyInput(price);
            } else {
              next.unitType = 'minor';
              next.unitPriceText = moneyInput(prod.minorSellPrice);
            }
          }
        }
        return next;
      }),
    );
  }

  function handleSubmitSale(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (createSaleMutation.isPending) return;
    setSaleFormError(null);

    const items = [];
    for (const line of saleLines) {
      if (!line.productId) {
        setSaleFormError('يرجى اختيار الصنف لكل بند.');
        return;
      }
      const qty = parseWholeQty(line.qtyText, { min: 1 });
      const unitPrice = parseMoney(line.unitPriceText);
      if (qty === null || unitPrice === null) {
        setSaleFormError('يرجى إدخال كمية صحيحة (>= 1) وسعر صحيح لكل بند.');
        return;
      }
      items.push({ productId: line.productId, unitType: line.unitType, qty, unitPrice });
    }

    const discountAmount = parseMoney(saleDiscountText || '0');
    const paidCash = parseMoney(salePaidCashText || '0');
    const paidWallet = parseMoney(salePaidWalletText || '0');
    const paidCard = parseMoney(salePaidCardText || '0');
    if (
      discountAmount === null ||
      paidCash === null ||
      paidWallet === null ||
      paidCard === null
    ) {
      setSaleFormError('قيم الخصم أو المدفوعات غير صالحة.');
      return;
    }

    if (draftTotals.remaining > 0 && !saleCustomerId) {
      setSaleFormError('البيع الآجل يتطلب اختيار عميل.');
      return;
    }

    createSaleMutation.mutate({
      customerId: saleCustomerId || null,
      date: saleDate,
      items,
      discountAmount,
      paidCash,
      paidWallet,
      paidCard,
      notes: saleNotes.trim(),
    });
  }

  function openInvoiceReturn(sale: SaleDetailResponse) {
    const initial: Record<string, string> = {};
    for (const item of sale.items) {
      initial[item.id] = '0';
    }
    setReturningSale(sale);
    setReturnQtyMap(initial);
    setReturnDate(todayInputInTz(timezone));
    setReturnSafeType('cash');
    setReturnNotes('');
    setReturnError(null);
  }

  function handleSubmitInvoiceReturn(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!returningSale || createReturnMutation.isPending) return;
    setReturnError(null);

    const items = [];
    for (const item of returningSale.items) {
      const raw = (returnQtyMap[item.id] ?? '0').trim();
      if (!raw || raw === '0') continue;
      const qty = parseWholeQty(raw, { min: 1 });
      if (qty === null || qty > item.remainingReturnableQty) {
        setReturnError(`كمية المرتجع للصنف "${item.productNameSnapshot}" غير صالحة.`);
        return;
      }
      items.push({ saleItemId: item.id, qty });
    }

    if (items.length === 0) {
      setReturnError('حدد كمية واحدة على الأقل للإرجاع.');
      return;
    }

    createReturnMutation.mutate({
      mode: 'invoice',
      saleId: returningSale.id,
      date: returnDate,
      items,
      refundSafeType: returnSafeType,
      notes: returnNotes.trim(),
    });
  }

  function handleSubmitAccountReturn(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (createReturnMutation.isPending) return;
    setAccError(null);

    if (!accCustomerId) {
      setAccError('يرجى اختيار العميل.');
      return;
    }

    const items = [];
    for (const line of accLines) {
      if (!line.productId) {
        setAccError('يرجى اختيار الصنف لكل بند.');
        return;
      }
      const qty = parseWholeQty(line.qtyText, { min: 1 });
      const unitPrice = parseMoney(line.unitPriceText);
      if (qty === null || unitPrice === null) {
        setAccError('يرجى إدخال كمية وسعر صحيحين.');
        return;
      }
      items.push({ productId: line.productId, unitType: line.unitType, qty, unitPrice });
    }

    createReturnMutation.mutate({
      mode: 'account',
      customerId: accCustomerId,
      date: accDate,
      items,
      refundSafeType: accSafeType,
      notes: accNotes.trim(),
    });
  }

  if (!clerkConfigured || !isSignedIn || !orgId) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {!isSignedIn ? <LogIn className="h-5 w-5 text-primary" /> : <Building2 className="h-5 w-5 text-primary" />}
            فواتير البيع والمرتجعات
          </CardTitle>
          <CardDescription>
            {!clerkConfigured
              ? 'أضف مفتاح VITE_CLERK_PUBLISHABLE_KEY لتفعيل المصادقة.'
              : !isSignedIn
                ? 'سجّل الدخول للوصول إلى فواتير البيع.'
                : 'اختر المتجر من الشريط العلوي للمتابعة.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link
            to={!isSignedIn ? '/sign-in' : '/onboarding'}
            className={buttonVariants({ size: 'sm', variant: 'outline' })}
          >
            {!isSignedIn ? 'تسجيل الدخول' : 'إعداد المتجر'}
          </Link>
        </CardContent>
      </Card>
    );
  }

  if (isLoadingContext && !tenantContext) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          جاري تحميل بيانات المتجر والصلاحيات...
        </CardContent>
      </Card>
    );
  }

  if (tenantContext && !canSell) {
    return (
      <Card className="border-amber-200 bg-amber-50/40">
        <CardHeader>
          <CardTitle className="text-amber-900">صلاحية غير كافية</CardTitle>
          <CardDescription className="text-amber-800">
            لا تملك صلاحية الوصول إلى فواتير البيع.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const invoices: SaleResponse[] = salesQuery.data ?? [];
  const activeInvoices = invoices.filter((i) => !i.cancelledAt);
  const totalSalesAmount = activeInvoices.reduce((acc, i) => acc + i.total, 0);
  const totalCollected = activeInvoices.reduce((acc, i) => acc + i.paidTotal, 0);
  const totalRemaining = activeInvoices.reduce((acc, i) => acc + i.remainingAmount, 0);
  const saleReturns: SaleReturnResponse[] = returnsQuery.data ?? [];

  return (
    <div className="space-y-6">
      <section className="no-print rounded-xl border border-border bg-card p-5 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                <Receipt className="h-5 w-5" />
              </span>
              <h2 className="text-xl font-bold text-foreground sm:text-2xl">
                فواتير البيع والمرتجعات
              </h2>
            </div>
            <p className="text-sm text-muted-foreground">
              إصدار فواتير البيع بخصم ذري من المخزون، الدفع المقسّم، وإدارة مرتجعات العملاء.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canManageReturns ? (
              <Button
                variant="outline"
                onClick={() => {
                  setAccCustomerId('');
                  setAccLines([{ productId: '', unitType: 'minor', qtyText: '1', unitPriceText: '' }]);
                  setAccDate(todayInputInTz(timezone));
                  setAccSafeType('cash');
                  setAccNotes('');
                  setAccError(null);
                  setAccountReturnOpen(true);
                }}
              >
                <RotateCcw className="h-4 w-4" />
                مرتجع على الحساب
              </Button>
            ) : null}
            <Button onClick={openNewSaleModal}>
              <Plus className="h-4 w-4" />
              فاتورة بيع جديدة
            </Button>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-border bg-muted/40 p-3">
            <p className="text-xs text-muted-foreground">إجمالي الفواتير النشطة</p>
            <p className="mt-1 text-lg font-bold text-foreground tabular-nums" dir="ltr">
              {formatMoney(totalSalesAmount, currencyLabel)}
            </p>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
            <p className="text-xs text-emerald-800">المحصل</p>
            <p className="mt-1 text-lg font-bold text-emerald-900 tabular-nums" dir="ltr">
              {formatMoney(totalCollected, currencyLabel)}
            </p>
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3">
            <p className="text-xs text-amber-800">المتبقي آجل</p>
            <p className="mt-1 text-lg font-bold text-amber-900 tabular-nums" dir="ltr">
              {formatMoney(totalRemaining, currencyLabel)}
            </p>
          </div>
        </div>
      </section>

      <div className="no-print flex flex-wrap items-center gap-2">
        <Button
          variant={tab === 'invoices' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setTab('invoices')}
        >
          فواتير البيع ({invoices.length})
        </Button>
        {canManageReturns ? (
          <Button
            variant={tab === 'returns' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setTab('returns')}
          >
            مرتجعات البيع
          </Button>
        ) : null}
      </div>

      <Card className="no-print">
        <CardContent className="p-4 flex flex-wrap items-end gap-3">
          {tab === 'invoices' ? (
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث برقم الفاتورة أو اسم العميل..."
                className="flex h-10 w-full rounded-md border border-input bg-background pr-9 pl-3 py-2 text-sm"
              />
            </div>
          ) : null}
          {tab === 'invoices' ? (
            <select
              value={paymentStatus}
              onChange={(e) => setPaymentStatus(e.target.value as PaymentStatusFilter)}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="all">كل الحالات</option>
              <option value="paid">مدفوعة بالكامل</option>
              <option value="partial">مدفوعة جزئياً</option>
              <option value="credit">آجل بالكامل</option>
            </select>
          ) : null}
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          />
          <label className="flex cursor-pointer items-center gap-2 text-sm pb-2">
            <input
              type="checkbox"
              checked={includeCancelled}
              onChange={(e) => setIncludeCancelled(e.target.checked)}
              className="h-4 w-4 accent-primary"
            />
            عرض الملغاة
          </label>
        </CardContent>
      </Card>

      {tab === 'invoices' ? (
        <Card className="no-print overflow-hidden">
          {salesQuery.isLoading ? (
            <CardContent className="py-12 text-center text-sm text-muted-foreground">
              جاري تحميل فواتير البيع...
            </CardContent>
          ) : salesQuery.isError ? (
            <CardContent className="p-5">
              <ErrorAlert message={salesQuery.error instanceof Error ? salesQuery.error.message : 'تعذر التحميل'} />
            </CardContent>
          ) : invoices.length === 0 ? (
            <CardContent className="py-12 text-center text-sm text-muted-foreground">
              لا توجد فواتير بيع مطابقة.
            </CardContent>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-sm">
                <thead className="border-b border-border bg-muted/50 text-xs font-bold text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">رقم الفاتورة</th>
                    <th className="px-4 py-3">التاريخ</th>
                    <th className="px-4 py-3">العميل</th>
                    <th className="px-4 py-3">الإجمالي</th>
                    <th className="px-4 py-3">المدفوع</th>
                    <th className="px-4 py-3">المتبقي</th>
                    <th className="px-4 py-3">الحالة</th>
                    <th className="px-4 py-3 text-left">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {invoices.map((inv) => (
                    <tr key={inv.id} className={cn('hover:bg-muted/30', inv.cancelledAt && 'opacity-65')}>
                      <td className="px-4 py-3 font-bold tabular-nums" dir="ltr">
                        {inv.invoiceNo}
                      </td>
                      <td className="px-4 py-3 tabular-nums" dir="ltr">
                        {displayDate(inv.date)}
                      </td>
                      <td className="px-4 py-3">{inv.customerNameSnapshot || 'عميل نقدي'}</td>
                      <td className="px-4 py-3 font-bold tabular-nums" dir="ltr">
                        {formatMoney(inv.total, currencyLabel)}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-emerald-700" dir="ltr">
                        {formatMoney(inv.paidTotal, currencyLabel)}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-amber-700" dir="ltr">
                        {formatMoney(inv.remainingAmount, currencyLabel)}
                      </td>
                      <td className="px-4 py-3">{statusBadgeForInvoice(inv)}</td>
                      <td className="px-4 py-3 text-left">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setDetailError(null);
                            setSelectedSaleId(inv.id);
                          }}
                        >
                          <Eye className="h-3.5 w-3.5" />
                          عرض
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : (
        <Card className="no-print overflow-hidden">
          {returnsQuery.isLoading ? (
            <CardContent className="py-12 text-center text-sm text-muted-foreground">
              جاري تحميل مرتجعات البيع...
            </CardContent>
          ) : saleReturns.length === 0 ? (
            <CardContent className="py-12 text-center text-sm text-muted-foreground">
              لا توجد مرتجعات بيع مسجلة.
            </CardContent>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-sm">
                <thead className="border-b border-border bg-muted/50 text-xs font-bold text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">رقم المرتجع</th>
                    <th className="px-4 py-3">النوع / الفاتورة</th>
                    <th className="px-4 py-3">التاريخ</th>
                    <th className="px-4 py-3">العميل</th>
                    <th className="px-4 py-3">إجمالي المرتجع</th>
                    <th className="px-4 py-3">خصم من الحساب</th>
                    <th className="px-4 py-3">رد نقدي</th>
                    <th className="px-4 py-3 text-left">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {saleReturns.map((ret) => (
                    <tr key={ret.id} className={cn(ret.cancelledAt && 'opacity-65')}>
                      <td className="px-4 py-3 font-bold tabular-nums" dir="ltr">
                        {ret.returnNo}
                      </td>
                      <td className="px-4 py-3">
                        {ret.mode === 'invoice' ? ret.saleInvoiceNo || 'على فاتورة' : 'على الحساب'}
                      </td>
                      <td className="px-4 py-3 tabular-nums" dir="ltr">
                        {displayDate(ret.date)}
                      </td>
                      <td className="px-4 py-3">{ret.customerNameSnapshot || 'عميل نقدي'}</td>
                      <td className="px-4 py-3 font-bold tabular-nums" dir="ltr">
                        {formatMoney(ret.totalRefund, currencyLabel)}
                      </td>
                      <td className="px-4 py-3 tabular-nums" dir="ltr">
                        {formatMoney(ret.creditApplied, currencyLabel)}
                      </td>
                      <td className="px-4 py-3 tabular-nums" dir="ltr">
                        {formatMoney(ret.cashRefund, currencyLabel)}
                      </td>
                      <td className="px-4 py-3 text-left">
                        {ret.cancelledAt ? (
                          <Badge variant="destructive">ملغى</Badge>
                        ) : (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-destructive hover:bg-red-50"
                            onClick={() => {
                              setCancelTarget({ kind: 'return', id: ret.id, label: ret.returnNo });
                              setCancelReason('');
                              setCancelError(null);
                            }}
                          >
                            <Ban className="h-3.5 w-3.5" />
                            إلغاء
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* New Sale Modal */}
      <Modal
        open={newSaleOpen}
        onClose={() => !createSaleMutation.isPending && setNewSaleOpen(false)}
        title="فاتورة بيع جديدة"
        description="تُحتسب الإجماليات والضريبة على الخادم بدقة القروش الصحيحة."
        maxWidth="2xl"
        footer={
          <>
            <Button variant="outline" onClick={() => setNewSaleOpen(false)}>
              إلغاء
            </Button>
            <Button
              type="submit"
              form="new-sale-form"
              disabled={createSaleMutation.isPending}
            >
              {createSaleMutation.isPending ? 'جاري الحفظ...' : 'حفظ الفاتورة'}
            </Button>
          </>
        }
      >
        <form id="new-sale-form" onSubmit={handleSubmitSale} className="space-y-4">
          {saleFormError ? <ErrorAlert message={saleFormError} /> : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs font-medium">العميل (مطلوب للبيع الآجل)</label>
              <select
                value={saleCustomerId}
                onChange={(e) => setSaleCustomerId(e.target.value)}
                className={INPUT_CLASS}
              >
                <option value="">عميل نقدي (بدون حساب)</option>
                {(customersQuery.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">التاريخ</label>
              <input
                type="date"
                value={saleDate}
                onChange={(e) => setSaleDate(e.target.value)}
                className={INPUT_CLASS}
                required
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold">الأصناف</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setSaleLines((prev) => [
                    ...prev,
                    { productId: '', unitType: 'minor', qtyText: '1', unitPriceText: '' },
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" />
                إضافة بند
              </Button>
            </div>

            {saleLines.map((line, idx) => {
              const prod = productMap.get(line.productId);
              return (
                <div key={idx} className="grid gap-2 rounded-lg border border-border p-2.5 sm:grid-cols-12">
                  <select
                    value={line.productId}
                    onChange={(e) => updateDraftLine(setSaleLines, idx, { productId: e.target.value })}
                    className={cn(INPUT_CLASS, 'sm:col-span-5')}
                  >
                    <option value="">اختر الصنف...</option>
                    {(productsQuery.data ?? []).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} (متاح: {p.stockQty} {p.minorUnitLabel})
                      </option>
                    ))}
                  </select>
                  <select
                    value={line.unitType}
                    onChange={(e) =>
                      updateDraftLine(setSaleLines, idx, { unitType: e.target.value as UnitType })
                    }
                    className={cn(INPUT_CLASS, 'sm:col-span-2')}
                  >
                    <option value="minor">{prod?.minorUnitLabel || 'صغرى'}</option>
                    {prod?.majorUnitLabel ? (
                      <option value="major">
                        {prod.majorUnitLabel} (×{prod.majorFactor})
                      </option>
                    ) : null}
                  </select>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    value={line.qtyText}
                    onChange={(e) => updateDraftLine(setSaleLines, idx, { qtyText: e.target.value })}
                    placeholder="الكمية"
                    className={cn(INPUT_CLASS, 'sm:col-span-2')}
                  />
                  <input
                    type="text"
                    value={line.unitPriceText}
                    onChange={(e) =>
                      updateDraftLine(setSaleLines, idx, { unitPriceText: e.target.value })
                    }
                    placeholder="السعر"
                    dir="ltr"
                    className={cn(INPUT_CLASS, 'sm:col-span-2')}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={saleLines.length === 1}
                    onClick={() => setSaleLines((prev) => prev.filter((_, i) => i !== idx))}
                    className="sm:col-span-1 text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              );
            })}
          </div>

          <div className="grid gap-3 rounded-lg border border-border bg-muted/30 p-3 sm:grid-cols-4">
            <div className="space-y-1">
              <label className="text-xs">الخصم</label>
              <input
                type="text"
                dir="ltr"
                value={saleDiscountText}
                onChange={(e) => setSaleDiscountText(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs">مدفوع كاش</label>
              <input
                type="text"
                dir="ltr"
                value={salePaidCashText}
                onChange={(e) => setSalePaidCashText(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs">مدفوع محفظة</label>
              <input
                type="text"
                dir="ltr"
                value={salePaidWalletText}
                onChange={(e) => setSalePaidWalletText(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            {cardSafeEnabled ? (
              <div className="space-y-1">
                <label className="text-xs">مدفوع بطاقة</label>
                <input
                  type="text"
                  dir="ltr"
                  value={salePaidCardText}
                  onChange={(e) => setSalePaidCardText(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/25 bg-accent/40 p-3 text-sm">
            <div className="space-y-0.5">
              <div>
                المجموع: <strong dir="ltr">{formatMoney(draftTotals.subtotal, currencyLabel)}</strong>
                {taxEnabled ? (
                  <span className="mr-3">
                    الضريبة ({(taxRateBps / 100).toFixed(2)}%):{' '}
                    <strong dir="ltr">{formatMoney(draftTotals.tax, currencyLabel)}</strong>
                  </span>
                ) : null}
              </div>
              <div>
                الإجمالي: <strong dir="ltr">{formatMoney(draftTotals.total, currencyLabel)}</strong>
                <span className="mr-3">
                  المتبقي:{' '}
                  <strong dir="ltr" className={draftTotals.remaining < 0 ? 'text-destructive' : ''}>
                    {formatMoney(draftTotals.remaining, currencyLabel)}
                  </strong>
                </span>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setSalePaidCashText(moneyInput(Math.max(0, draftTotals.total)));
                setSalePaidWalletText('0');
                setSalePaidCardText('0');
              }}
            >
              دفع كامل كاش
            </Button>
          </div>

          <input
            type="text"
            value={saleNotes}
            onChange={(e) => setSaleNotes(e.target.value)}
            placeholder="ملاحظات اختيارية..."
            className={INPUT_CLASS}
          />
        </form>
      </Modal>

      {/* Sale Detail Modal */}
      <Modal
        open={Boolean(selectedSaleId)}
        onClose={() => setSelectedSaleId(null)}
        title={saleDetailQuery.data ? `فاتورة بيع ${saleDetailQuery.data.invoiceNo}` : 'تفاصيل الفاتورة'}
        maxWidth="2xl"
        footer={
          saleDetailQuery.data ? (
            <div className="no-print flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => window.print()}>
                <Printer className="h-4 w-4" />
                طباعة
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setEmailModalSaleId(saleDetailQuery.data!.id);
                  setEmailTo('');
                  setEmailStatus(null);
                }}
              >
                <Mail className="h-4 w-4" />
                إرسال بالبريد
              </Button>
              {canManageReturns &&
              !saleDetailQuery.data.cancelledAt &&
              saleDetailQuery.data.items.some((i) => i.remainingReturnableQty > 0) ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => openInvoiceReturn(saleDetailQuery.data!)}
                >
                  <RotateCcw className="h-4 w-4" />
                  عمل مرتجع
                </Button>
              ) : null}
              {canManageReturns && !saleDetailQuery.data.cancelledAt ? (
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    setCancelTarget({
                      kind: 'sale',
                      id: saleDetailQuery.data!.id,
                      label: saleDetailQuery.data!.invoiceNo,
                    });
                    setCancelReason('');
                    setCancelError(null);
                  }}
                >
                  <Ban className="h-4 w-4" />
                  إلغاء الفاتورة
                </Button>
              ) : null}
            </div>
          ) : null
        }
      >
        {detailError ? <ErrorAlert message={detailError} /> : null}
        {saleDetailQuery.isLoading ? (
          <p className="py-6 text-center text-sm text-muted-foreground">جاري التحميل...</p>
        ) : saleDetailQuery.data ? (
          <div className="space-y-4">
            <div className="grid gap-2 text-sm sm:grid-cols-3">
              <div>العميل: <strong>{saleDetailQuery.data.customerNameSnapshot || 'عميل نقدي'}</strong></div>
              <div>التاريخ: <strong dir="ltr">{displayDate(saleDetailQuery.data.date)}</strong></div>
              <div>الحالة: {statusBadgeForInvoice(saleDetailQuery.data)}</div>
            </div>
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-right text-sm">
                <thead className="border-b border-border bg-muted/50 text-xs font-bold">
                  <tr>
                    <th className="px-3 py-2">الصنف</th>
                    <th className="px-3 py-2">الكمية</th>
                    <th className="px-3 py-2">المرتجع</th>
                    <th className="px-3 py-2">السعر</th>
                    <th className="px-3 py-2">الإجمالي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {saleDetailQuery.data.items.map((item) => (
                    <tr key={item.id}>
                      <td className="px-3 py-2">{item.productNameSnapshot}</td>
                      <td className="px-3 py-2">{item.qty} {item.unitLabelSnapshot}</td>
                      <td className="px-3 py-2">{item.returnedQty}</td>
                      <td className="px-3 py-2 tabular-nums" dir="ltr">{formatMoney(item.unitPrice, currencyLabel)}</td>
                      <td className="px-3 py-2 font-bold tabular-nums" dir="ltr">{formatMoney(item.lineTotal, currencyLabel)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid gap-2 rounded-lg bg-muted/40 p-3 text-sm sm:grid-cols-3">
              <div>الإجمالي: <strong dir="ltr">{formatMoney(saleDetailQuery.data.total, currencyLabel)}</strong></div>
              <div>المدفوع: <strong dir="ltr">{formatMoney(saleDetailQuery.data.paidTotal, currencyLabel)}</strong></div>
              <div>المتبقي: <strong dir="ltr">{formatMoney(saleDetailQuery.data.remainingAmount, currencyLabel)}</strong></div>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Return From Invoice Modal */}
      <Modal
        open={Boolean(returningSale)}
        onClose={() => !createReturnMutation.isPending && setReturningSale(null)}
        title={`مرتجع على فاتورة ${returningSale?.invoiceNo ?? ''}`}
        maxWidth="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setReturningSale(null)}>إلغاء</Button>
            <Button type="submit" form="invoice-return-form" disabled={createReturnMutation.isPending}>
              {createReturnMutation.isPending ? 'جاري التنفيذ...' : 'اعتماد المرتجع'}
            </Button>
          </>
        }
      >
        <form id="invoice-return-form" onSubmit={handleSubmitInvoiceReturn} className="space-y-3">
          {returnError ? <ErrorAlert message={returnError} /> : null}
          {returningSale?.items.map((item) => (
            <div key={item.id} className="flex items-center justify-between gap-3 rounded-lg border border-border p-2.5 text-sm">
              <div>
                <div className="font-bold">{item.productNameSnapshot}</div>
                <div className="text-xs text-muted-foreground">
                  متاح للإرجاع: {item.remainingReturnableQty} {item.unitLabelSnapshot}
                </div>
              </div>
              <input
                type="number"
                min={0}
                max={item.remainingReturnableQty}
                value={returnQtyMap[item.id] ?? '0'}
                onChange={(e) => setReturnQtyMap((prev) => ({ ...prev, [item.id]: e.target.value }))}
                className="h-9 w-24 rounded-md border border-input px-2 text-center"
              />
            </div>
          ))}
          <div className="grid gap-3 sm:grid-cols-2">
            <input type="date" value={returnDate} onChange={(e) => setReturnDate(e.target.value)} className={INPUT_CLASS} required />
            <select value={returnSafeType} onChange={(e) => setReturnSafeType(e.target.value as SafeType)} className={INPUT_CLASS}>
              {availableSafes.map((s) => (
                <option key={s} value={s}>رد نقدي من {SAFE_LABELS[s]}</option>
              ))}
            </select>
          </div>
          <input type="text" value={returnNotes} onChange={(e) => setReturnNotes(e.target.value)} placeholder="ملاحظات..." className={INPUT_CLASS} />
        </form>
      </Modal>

      {/* Account Return Modal */}
      <Modal
        open={accountReturnOpen}
        onClose={() => !createReturnMutation.isPending && setAccountReturnOpen(false)}
        title="مرتجع بيع على الحساب"
        maxWidth="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setAccountReturnOpen(false)}>إلغاء</Button>
            <Button type="submit" form="account-return-form" disabled={createReturnMutation.isPending}>
              اعتماد المرتجع
            </Button>
          </>
        }
      >
        <form id="account-return-form" onSubmit={handleSubmitAccountReturn} className="space-y-3">
          {accError ? <ErrorAlert message={accError} /> : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <select value={accCustomerId} onChange={(e) => setAccCustomerId(e.target.value)} className={INPUT_CLASS} required>
              <option value="">اختر العميل...</option>
              {(customersQuery.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <input type="date" value={accDate} onChange={(e) => setAccDate(e.target.value)} className={INPUT_CLASS} required />
          </div>
          {accLines.map((line, idx) => (
            <div key={idx} className="grid gap-2 sm:grid-cols-12">
              <select
                value={line.productId}
                onChange={(e) => updateDraftLine(setAccLines, idx, { productId: e.target.value })}
                className={cn(INPUT_CLASS, 'sm:col-span-6')}
              >
                <option value="">اختر الصنف...</option>
                {(productsQuery.data ?? []).map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
              <input type="number" min={1} value={line.qtyText} onChange={(e) => updateDraftLine(setAccLines, idx, { qtyText: e.target.value })} className={cn(INPUT_CLASS, 'sm:col-span-3')} />
              <input type="text" dir="ltr" value={line.unitPriceText} onChange={(e) => updateDraftLine(setAccLines, idx, { unitPriceText: e.target.value })} placeholder="السعر" className={cn(INPUT_CLASS, 'sm:col-span-3')} />
            </div>
          ))}
          <select value={accSafeType} onChange={(e) => setAccSafeType(e.target.value as SafeType)} className={INPUT_CLASS}>
            {availableSafes.map((s) => (
              <option key={s} value={s}>خزنة الرد النقدي: {SAFE_LABELS[s]}</option>
            ))}
          </select>
          <input type="text" value={accNotes} onChange={(e) => setAccNotes(e.target.value)} placeholder="ملاحظات..." className={INPUT_CLASS} />
        </form>
      </Modal>

      {/* Email Invoice Modal */}
      <Modal
        open={Boolean(emailModalSaleId)}
        onClose={() => setEmailModalSaleId(null)}
        title="إرسال الفاتورة بالبريد الإلكتروني"
        maxWidth="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setEmailModalSaleId(null)}>إغلاق</Button>
            <Button
              disabled={emailMutation.isPending || !emailTo.trim()}
              onClick={() => emailModalSaleId && emailMutation.mutate({ id: emailModalSaleId, to: emailTo.trim() })}
            >
              {emailMutation.isPending ? 'جاري الإرسال...' : 'إرسال'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <input type="email" dir="ltr" value={emailTo} onChange={(e) => setEmailTo(e.target.value)} placeholder="customer@example.com" className={INPUT_CLASS} />
          {emailStatus ? <p className="text-sm text-foreground">{emailStatus}</p> : null}
        </div>
      </Modal>

      {/* Cancel Modal */}
      <Modal
        open={Boolean(cancelTarget)}
        onClose={() => !cancelMutation.isPending && setCancelTarget(null)}
        title={`تأكيد إلغاء ${cancelTarget?.label ?? ''}`}
        maxWidth="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setCancelTarget(null)}>تراجع</Button>
            <Button
              variant="destructive"
              disabled={cancelMutation.isPending}
              onClick={() => cancelTarget && cancelMutation.mutate({ ...cancelTarget, reason: cancelReason.trim() })}
            >
              تأكيد الإلغاء
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {cancelError ? <ErrorAlert message={cancelError} /> : null}
          <input type="text" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="سبب الإلغاء (اختياري)" className={INPUT_CLASS} />
        </div>
      </Modal>
    </div>
  );
}
