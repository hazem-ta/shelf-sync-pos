import {
  computeBaseUnitCost,
  DEFAULT_TIMEZONE,
  displayDate,
  formatMoney,
  moneyInput,
  parseMoney,
  parseWholeQty,
  type PaymentStatusFilter,
  type ProductResponse,
  type PurchaseDetailResponse,
  type PurchaseResponse,
  type PurchaseReturnResponse,
  type SafeType,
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
  Plus,
  Printer,
  RotateCcw,
  Search,
  Trash2,
  Truck,
} from 'lucide-react';
import { type FormEvent, useMemo, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Modal } from '@/components/ui/modal';
import {
  cancelPurchase,
  cancelPurchaseReturn,
  createIdempotencyKey,
  createPurchase,
  createPurchaseReturn,
  fetchProducts,
  fetchPurchaseDetail,
  fetchPurchaseReturns,
  fetchPurchases,
  fetchSuppliers,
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

interface DraftPurchaseLine {
  productId: string;
  unitType: UnitType;
  qtyText: string;
  unitCostText: string;
}

function ErrorAlert({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
      <span>{message}</span>
    </div>
  );
}

function statusBadge(row: { cancelledAt: string | null; paidTotal: number; remainingAmount: number }) {
  if (row.cancelledAt) return <Badge variant="destructive">ملغاة</Badge>;
  if (row.remainingAmount === 0) return <Badge variant="success">مدفوعة</Badge>;
  if (row.paidTotal > 0) return <Badge variant="warning">جزئية</Badge>;
  return <Badge variant="outline">آجل</Badge>;
}

export function PurchasesPage() {
  const { clerkConfigured, isSignedIn, orgId, getToken, tenantContext, isLoadingContext, can } =
    useTenantSession();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<'invoices' | 'returns'>('invoices');
  const [search, setSearch] = useState('');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatusFilter>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [includeCancelled, setIncludeCancelled] = useState(false);

  // New Purchase Modal
  const [newOpen, setNewOpen] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [supplierInvoiceRef, setSupplierInvoiceRef] = useState('');
  const [purchaseDate, setPurchaseDate] = useState('');
  const [lines, setLines] = useState<DraftPurchaseLine[]>([
    { productId: '', unitType: 'minor', qtyText: '1', unitCostText: '' },
  ]);
  const [discountText, setDiscountText] = useState('0');
  const [paidCashText, setPaidCashText] = useState('0');
  const [paidWalletText, setPaidWalletText] = useState('0');
  const [paidCardText, setPaidCardText] = useState('0');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const purchaseIdemKeyRef = useRef<string>(createIdempotencyKey());
  const returnIdemKeyRef = useRef<string>(createIdempotencyKey());

  // Detail Modal
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Return From Purchase Modal
  const [returningPurchase, setReturningPurchase] = useState<PurchaseDetailResponse | null>(null);
  const [returnQtyMap, setReturnQtyMap] = useState<Record<string, string>>({});
  const [returnDate, setReturnDate] = useState('');
  const [returnSafeType, setReturnSafeType] = useState<SafeType>('cash');
  const [returnNotes, setReturnNotes] = useState('');
  const [returnError, setReturnError] = useState<string | null>(null);

  // Account Return Modal
  const [accReturnOpen, setAccReturnOpen] = useState(false);
  const [accSupplierId, setAccSupplierId] = useState('');
  const [accLines, setAccLines] = useState<DraftPurchaseLine[]>([
    { productId: '', unitType: 'minor', qtyText: '1', unitCostText: '' },
  ]);
  const [accDate, setAccDate] = useState('');
  const [accSafeType, setAccSafeType] = useState<SafeType>('cash');
  const [accNotes, setAccNotes] = useState('');
  const [accError, setAccError] = useState<string | null>(null);

  // Cancel Modal
  const [cancelTarget, setCancelTarget] = useState<{ kind: 'purchase' | 'return'; id: string; label: string } | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState<string | null>(null);

  const timezone = tenantContext?.settings.timezone || DEFAULT_TIMEZONE;
  const currencyLabel = tenantContext?.settings.currencyLabel || 'ج.م';
  const cardSafeEnabled = Boolean(tenantContext?.settings.cardSafeEnabled);
  const canManagePurchases = can('purchases:manage');
  const canManageReturns = can('returns:manage');
  const sessionReady = Boolean(clerkConfigured && isSignedIn && orgId);

  const availableSafes = useMemo<SafeType[]>(
    () => (cardSafeEnabled ? ['cash', 'wallet', 'card'] : ['cash', 'wallet']),
    [cardSafeEnabled],
  );

  const purchasesQuery = useQuery({
    queryKey: ['purchases', orgId, { search, paymentStatus, fromDate, toDate, includeCancelled }],
    queryFn: async () => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return fetchPurchases(token, {
        search: search.trim() || undefined,
        paymentStatus,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        includeCancelled,
      });
    },
    enabled: sessionReady && Boolean(tenantContext) && canManagePurchases,
  });

  const returnsQuery = useQuery({
    queryKey: ['purchase-returns', orgId, { fromDate, toDate, includeCancelled }],
    queryFn: async () => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return fetchPurchaseReturns(token, {
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        includeCancelled,
      });
    },
    enabled: sessionReady && Boolean(tenantContext) && canManageReturns && tab === 'returns',
  });

  const productsQuery = useQuery({
    queryKey: ['catalog', 'products', orgId, 'active-picker'],
    queryFn: async () => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return fetchProducts(token);
    },
    enabled: sessionReady && (newOpen || accReturnOpen),
  });

  const suppliersQuery = useQuery({
    queryKey: ['parties', 'supplier', orgId, 'picker'],
    queryFn: async () => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return fetchSuppliers(token);
    },
    enabled: sessionReady && (newOpen || accReturnOpen),
  });

  const detailQuery = useQuery({
    queryKey: ['purchase-detail', orgId, selectedId],
    queryFn: async () => {
      const token = await getToken();
      if (!token || !selectedId) throw new Error('تعذر تحميل الفاتورة');
      return fetchPurchaseDetail(token, selectedId);
    },
    enabled: sessionReady && Boolean(selectedId),
  });

  const productMap = useMemo(() => {
    const map = new Map<string, ProductResponse>();
    for (const p of productsQuery.data ?? []) map.set(p.id, p);
    return map;
  }, [productsQuery.data]);

  async function invalidateAll() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['purchases', orgId] }),
      queryClient.invalidateQueries({ queryKey: ['purchase-returns', orgId] }),
      queryClient.invalidateQueries({ queryKey: ['purchase-detail', orgId] }),
      queryClient.invalidateQueries({ queryKey: ['catalog', 'products', orgId] }),
      queryClient.invalidateQueries({ queryKey: ['parties', 'supplier', orgId] }),
      queryClient.invalidateQueries({ queryKey: ['party-statement', 'supplier', orgId] }),
      queryClient.invalidateQueries({ queryKey: ['safes-summary', orgId] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary', orgId] }),
      queryClient.invalidateQueries({ queryKey: ['reports-overview', orgId] }),
    ]);
  }

  const draftTotals = useMemo(() => {
    let subtotal = 0;
    for (const line of lines) {
      const qty = parseWholeQty(line.qtyText, { min: 1 }) ?? 0;
      const cost = parseMoney(line.unitCostText) ?? 0;
      subtotal += qty * cost;
    }
    const discount = parseMoney(discountText || '0') ?? 0;
    const total = Math.max(0, subtotal - discount);
    const paid =
      (parseMoney(paidCashText || '0') ?? 0) +
      (parseMoney(paidWalletText || '0') ?? 0) +
      (parseMoney(paidCardText || '0') ?? 0);
    return { subtotal, discount, total, paid, remaining: total - paid };
  }, [lines, discountText, paidCashText, paidWalletText, paidCardText]);

  const createPurchaseMutation = useMutation({
    mutationFn: async (payload: Parameters<typeof createPurchase>[1]) => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return createPurchase(token, payload, purchaseIdemKeyRef.current);
    },
    onSuccess: async (created) => {
      purchaseIdemKeyRef.current = createIdempotencyKey();
      await invalidateAll();
      setNewOpen(false);
      setFormError(null);
      setSelectedId(created.id);
    },
    onError: (err) => setFormError(err instanceof Error ? err.message : 'تعذر حفظ الفاتورة'),
  });

  const createReturnMutation = useMutation({
    mutationFn: async (payload: Parameters<typeof createPurchaseReturn>[1]) => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return createPurchaseReturn(token, payload, returnIdemKeyRef.current);
    },
    onSuccess: async () => {
      returnIdemKeyRef.current = createIdempotencyKey();
      await invalidateAll();
      setReturningPurchase(null);
      setAccReturnOpen(false);
      setReturnError(null);
      setAccError(null);
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'تعذر تسجيل المرتجع';
      if (returningPurchase) setReturnError(msg);
      else setAccError(msg);
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async (target: { kind: 'purchase' | 'return'; id: string; reason: string }) => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      if (target.kind === 'purchase') return cancelPurchase(token, target.id, { reason: target.reason });
      return cancelPurchaseReturn(token, target.id, { reason: target.reason });
    },
    onSuccess: async () => {
      await invalidateAll();
      setCancelTarget(null);
      setCancelReason('');
      setCancelError(null);
    },
    onError: (err) => setCancelError(err instanceof Error ? err.message : 'تعذر الإلغاء'),
  });

  function updateDraftLine(
    setter: typeof setLines,
    idx: number,
    patch: Partial<DraftPurchaseLine>,
  ) {
    setter((prev) =>
      prev.map((line, i) => {
        if (i !== idx) return line;
        const next = { ...line, ...patch };
        if (patch.productId !== undefined || patch.unitType !== undefined) {
          const prod = productMap.get(next.productId);
          if (prod && prod.unitCost !== null) {
            if (next.unitType === 'major' && prod.majorUnitLabel && prod.majorFactor) {
              next.unitCostText = moneyInput(prod.unitCost * prod.majorFactor);
            } else {
              next.unitType = 'minor';
              next.unitCostText = moneyInput(prod.unitCost);
            }
          }
        }
        return next;
      }),
    );
  }

  function handleSubmitPurchase(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (createPurchaseMutation.isPending) return;
    setFormError(null);
    if (!supplierId) {
      setFormError('يرجى اختيار المورد.');
      return;
    }
    const items = [];
    for (const line of lines) {
      if (!line.productId) {
        setFormError('يرجى اختيار الصنف لكل بند.');
        return;
      }
      const qty = parseWholeQty(line.qtyText, { min: 1 });
      const unitCost = parseMoney(line.unitCostText);
      if (qty === null || unitCost === null) {
        setFormError('يرجى إدخال كمية صحيحة وتكلفة صالحة.');
        return;
      }
      items.push({ productId: line.productId, unitType: line.unitType, qty, unitCost });
    }
    const discountAmount = parseMoney(discountText || '0');
    const paidCash = parseMoney(paidCashText || '0');
    const paidWallet = parseMoney(paidWalletText || '0');
    const paidCard = parseMoney(paidCardText || '0');
    if (discountAmount === null || paidCash === null || paidWallet === null || paidCard === null) {
      setFormError('قيم الخصم أو المدفوعات غير صالحة.');
      return;
    }
    createPurchaseMutation.mutate({
      supplierId,
      supplierInvoiceRef: supplierInvoiceRef.trim(),
      date: purchaseDate,
      items,
      discountAmount,
      paidCash,
      paidWallet,
      paidCard,
      notes: notes.trim(),
    });
  }

  function handleSubmitInvoiceReturn(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!returningPurchase || createReturnMutation.isPending) return;
    setReturnError(null);
    const items = [];
    for (const item of returningPurchase.items) {
      const raw = (returnQtyMap[item.id] ?? '0').trim();
      if (!raw || raw === '0') continue;
      const qty = parseWholeQty(raw, { min: 1 });
      if (qty === null || qty > item.remainingReturnableQty) {
        setReturnError(`كمية المرتجع للصنف "${item.productNameSnapshot}" غير صالحة.`);
        return;
      }
      items.push({ purchaseItemId: item.id, qty });
    }
    if (items.length === 0) {
      setReturnError('حدد كمية واحدة على الأقل للإرجاع.');
      return;
    }
    createReturnMutation.mutate({
      mode: 'invoice',
      purchaseId: returningPurchase.id,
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
    if (!accSupplierId) {
      setAccError('يرجى اختيار المورد.');
      return;
    }
    const items = [];
    for (const line of accLines) {
      if (!line.productId) {
        setAccError('يرجى اختيار الصنف.');
        return;
      }
      const qty = parseWholeQty(line.qtyText, { min: 1 });
      const unitCost = parseMoney(line.unitCostText);
      if (qty === null || unitCost === null) {
        setAccError('يرجى إدخال كمية وتكلفة صحيحة.');
        return;
      }
      items.push({ productId: line.productId, unitType: line.unitType, qty, unitCost });
    }
    createReturnMutation.mutate({
      mode: 'account',
      supplierId: accSupplierId,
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
            المشتريات ومرتجعات التوريد
          </CardTitle>
          <CardDescription>
            {!clerkConfigured
              ? 'أضف مفتاح VITE_CLERK_PUBLISHABLE_KEY لتفعيل المصادقة.'
              : !isSignedIn
                ? 'سجّل الدخول للوصول إلى المشتريات.'
                : 'اختر المتجر من الشريط العلوي للمتابعة.'}
          </CardDescription>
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

  if (tenantContext && !canManagePurchases) {
    return (
      <Card className="border-amber-200 bg-amber-50/40">
        <CardHeader>
          <CardTitle className="text-amber-900">صلاحية غير كافية</CardTitle>
          <CardDescription className="text-amber-800">لا تملك صلاحية إدارة المشتريات.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const list: PurchaseResponse[] = purchasesQuery.data ?? [];
  const activeList = list.filter((p) => !p.cancelledAt);
  const totalAmount = activeList.reduce((acc, p) => acc + p.total, 0);
  const totalPaid = activeList.reduce((acc, p) => acc + p.paidTotal, 0);
  const totalRemaining = activeList.reduce((acc, p) => acc + p.remainingAmount, 0);
  const purchaseReturns: PurchaseReturnResponse[] = returnsQuery.data ?? [];

  return (
    <div className="space-y-6">
      <section className="no-print rounded-xl border border-border bg-card p-5 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                <Truck className="h-5 w-5" />
              </span>
              <h2 className="text-xl font-bold text-foreground sm:text-2xl">
                المشتريات ومرتجعات التوريد
              </h2>
            </div>
            <p className="text-sm text-muted-foreground">
              تسجيل فواتير التوريد وتحديث آخر تكلفة شراء والمخزون تلقائياً.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canManageReturns ? (
              <Button
                variant="outline"
                onClick={() => {
                  returnIdemKeyRef.current = createIdempotencyKey();
                  setAccSupplierId('');
                  setAccLines([{ productId: '', unitType: 'minor', qtyText: '1', unitCostText: '' }]);
                  setAccDate(todayInputInTz(timezone));
                  setAccSafeType('cash');
                  setAccNotes('');
                  setAccError(null);
                  setAccReturnOpen(true);
                }}
              >
                <RotateCcw className="h-4 w-4" />
                مرتجع توريد على الحساب
              </Button>
            ) : null}
            <Button
              onClick={() => {
                purchaseIdemKeyRef.current = createIdempotencyKey();
                setSupplierId('');
                setSupplierInvoiceRef('');
                setPurchaseDate(todayInputInTz(timezone));
                setLines([{ productId: '', unitType: 'minor', qtyText: '1', unitCostText: '' }]);
                setDiscountText('0');
                setPaidCashText('0');
                setPaidWalletText('0');
                setPaidCardText('0');
                setNotes('');
                setFormError(null);
                setNewOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              فاتورة مشتريات جديدة
            </Button>
          </div>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-border bg-muted/40 p-3">
            <p className="text-xs text-muted-foreground">إجمالي المشتريات النشطة</p>
            <p className="mt-1 text-lg font-bold tabular-nums" dir="ltr">{formatMoney(totalAmount, currencyLabel)}</p>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
            <p className="text-xs text-emerald-800">المدفوع</p>
            <p className="mt-1 text-lg font-bold text-emerald-900 tabular-nums" dir="ltr">{formatMoney(totalPaid, currencyLabel)}</p>
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3">
            <p className="text-xs text-amber-800">مستحقات الموردين</p>
            <p className="mt-1 text-lg font-bold text-amber-900 tabular-nums" dir="ltr">{formatMoney(totalRemaining, currencyLabel)}</p>
          </div>
        </div>
      </section>

      <div className="no-print flex gap-2">
        <Button variant={tab === 'invoices' ? 'default' : 'outline'} size="sm" onClick={() => setTab('invoices')}>
          فواتير المشتريات ({list.length})
        </Button>
        {canManageReturns ? (
          <Button variant={tab === 'returns' ? 'default' : 'outline'} size="sm" onClick={() => setTab('returns')}>
            مرتجعات التوريد
          </Button>
        ) : null}
      </div>

      <Card className="no-print">
        <CardContent className="p-4 flex flex-wrap items-end gap-3">
          {tab === 'invoices' ? (
            <>
              <div className="relative flex-1 min-w-[200px]">
                <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="بحث برقم الفاتورة أو المورد..." className="flex h-10 w-full rounded-md border border-input bg-background pr-9 pl-3 py-2 text-sm" />
              </div>
              <select value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value as PaymentStatusFilter)} className="h-10 rounded-md border border-input bg-background px-3 text-sm">
                <option value="all">كل الحالات</option>
                <option value="paid">مدفوعة</option>
                <option value="partial">جزئية</option>
                <option value="credit">آجل</option>
              </select>
            </>
          ) : null}
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm" />
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm" />
          <label className="flex cursor-pointer items-center gap-2 text-sm pb-2">
            <input type="checkbox" checked={includeCancelled} onChange={(e) => setIncludeCancelled(e.target.checked)} className="h-4 w-4 accent-primary" />
            عرض الملغاة
          </label>
        </CardContent>
      </Card>

      {tab === 'invoices' ? (
        <Card className="no-print overflow-hidden">
          {purchasesQuery.isLoading ? (
            <CardContent className="py-12 text-center text-sm text-muted-foreground">جاري تحميل المشتريات...</CardContent>
          ) : purchasesQuery.isError ? (
            <CardContent className="p-5">
              <ErrorAlert message={purchasesQuery.error instanceof Error ? purchasesQuery.error.message : 'تعذر تحميل المشتريات'} />
            </CardContent>
          ) : list.length === 0 ? (
            <CardContent className="py-12 text-center text-sm text-muted-foreground">لا توجد فواتير مشتريات مطابقة.</CardContent>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-sm">
                <thead className="border-b border-border bg-muted/50 text-xs font-bold text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">رقم الفاتورة</th>
                    <th className="px-4 py-3">التاريخ</th>
                    <th className="px-4 py-3">المورد</th>
                    <th className="px-4 py-3">الإجمالي</th>
                    <th className="px-4 py-3">المدفوع</th>
                    <th className="px-4 py-3">المتبقي</th>
                    <th className="px-4 py-3">الحالة</th>
                    <th className="px-4 py-3 text-left">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {list.map((p) => (
                    <tr key={p.id} className={cn('hover:bg-muted/30', p.cancelledAt && 'opacity-65')}>
                      <td className="px-4 py-3 font-bold tabular-nums" dir="ltr">{p.purchaseNo}</td>
                      <td className="px-4 py-3 tabular-nums" dir="ltr">{displayDate(p.date)}</td>
                      <td className="px-4 py-3">{p.supplierNameSnapshot}</td>
                      <td className="px-4 py-3 font-bold tabular-nums" dir="ltr">{formatMoney(p.total, currencyLabel)}</td>
                      <td className="px-4 py-3 tabular-nums text-emerald-700" dir="ltr">{formatMoney(p.paidTotal, currencyLabel)}</td>
                      <td className="px-4 py-3 tabular-nums text-amber-700" dir="ltr">{formatMoney(p.remainingAmount, currencyLabel)}</td>
                      <td className="px-4 py-3">{statusBadge(p)}</td>
                      <td className="px-4 py-3 text-left">
                        <Button variant="outline" size="sm" onClick={() => setSelectedId(p.id)}>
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
            <CardContent className="py-12 text-center text-sm text-muted-foreground">جاري التحميل...</CardContent>
          ) : returnsQuery.isError ? (
            <CardContent className="p-5">
              <ErrorAlert message={returnsQuery.error instanceof Error ? returnsQuery.error.message : 'تعذر تحميل المرتجعات'} />
            </CardContent>
          ) : purchaseReturns.length === 0 ? (
            <CardContent className="py-12 text-center text-sm text-muted-foreground">لا توجد مرتجعات توريد.</CardContent>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-sm">
                <thead className="border-b border-border bg-muted/50 text-xs font-bold text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">رقم المرتجع</th>
                    <th className="px-4 py-3">النوع / الفاتورة</th>
                    <th className="px-4 py-3">التاريخ</th>
                    <th className="px-4 py-3">المورد</th>
                    <th className="px-4 py-3">الإجمالي</th>
                    <th className="px-4 py-3">خصم من الحساب</th>
                    <th className="px-4 py-3">استرداد نقدي</th>
                    <th className="px-4 py-3 text-left">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {purchaseReturns.map((ret) => (
                    <tr key={ret.id} className={cn(ret.cancelledAt && 'opacity-65')}>
                      <td className="px-4 py-3 font-bold tabular-nums" dir="ltr">{ret.returnNo}</td>
                      <td className="px-4 py-3">{ret.mode === 'invoice' ? ret.purchaseNo || 'على فاتورة' : 'على الحساب'}</td>
                      <td className="px-4 py-3 tabular-nums" dir="ltr">{displayDate(ret.date)}</td>
                      <td className="px-4 py-3">{ret.supplierNameSnapshot}</td>
                      <td className="px-4 py-3 font-bold tabular-nums" dir="ltr">{formatMoney(ret.totalRefund, currencyLabel)}</td>
                      <td className="px-4 py-3 tabular-nums" dir="ltr">{formatMoney(ret.creditApplied, currencyLabel)}</td>
                      <td className="px-4 py-3 tabular-nums" dir="ltr">{formatMoney(ret.cashRefund, currencyLabel)}</td>
                      <td className="px-4 py-3 text-left">
                        {ret.cancelledAt ? (
                          <Badge variant="destructive">ملغى</Badge>
                        ) : (
                          <Button variant="ghost" size="sm" className="text-destructive hover:bg-red-50" onClick={() => { setCancelTarget({ kind: 'return', id: ret.id, label: ret.returnNo }); setCancelReason(''); setCancelError(null); }}>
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

      {/* New Purchase Modal */}
      <Modal
        open={newOpen}
        onClose={() => !createPurchaseMutation.isPending && setNewOpen(false)}
        title="فاتورة مشتريات جديدة"
        maxWidth="2xl"
        footer={
          <>
            <Button variant="outline" onClick={() => setNewOpen(false)}>إلغاء</Button>
            <Button type="submit" form="new-purchase-form" disabled={createPurchaseMutation.isPending}>
              {createPurchaseMutation.isPending ? 'جاري الحفظ...' : 'حفظ الفاتورة'}
            </Button>
          </>
        }
      >
        <form id="new-purchase-form" onSubmit={handleSubmitPurchase} className="space-y-4">
          {formError ? <ErrorAlert message={formError} /> : null}
          <div className="grid gap-3 sm:grid-cols-3">
            <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className={INPUT_CLASS} required>
              <option value="">اختر المورد...</option>
              {(suppliersQuery.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            <input type="text" value={supplierInvoiceRef} onChange={(e) => setSupplierInvoiceRef(e.target.value)} placeholder="مرجع فاتورة المورد (اختياري)" className={INPUT_CLASS} />
            <input type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} className={INPUT_CLASS} required />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold">بنود التوريد</span>
              <Button type="button" variant="outline" size="sm" onClick={() => setLines((prev) => [...prev, { productId: '', unitType: 'minor', qtyText: '1', unitCostText: '' }])}>
                <Plus className="h-3.5 w-3.5" />
                إضافة بند
              </Button>
            </div>
            {lines.map((line, idx) => {
              const prod = productMap.get(line.productId);
              const factor = line.unitType === 'major' && prod?.majorFactor ? prod.majorFactor : 1;
              const costPiastres = parseMoney(line.unitCostText);
              const baseCost = costPiastres !== null ? computeBaseUnitCost(costPiastres, factor) : null;
              return (
                <div key={idx} className="space-y-1 rounded-lg border border-border p-2.5">
                  <div className="grid gap-2 sm:grid-cols-12">
                    <select value={line.productId} onChange={(e) => updateDraftLine(setLines, idx, { productId: e.target.value })} className={cn(INPUT_CLASS, 'sm:col-span-5')}>
                      <option value="">اختر الصنف...</option>
                      {(productsQuery.data ?? []).map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                    <select value={line.unitType} onChange={(e) => updateDraftLine(setLines, idx, { unitType: e.target.value as UnitType })} className={cn(INPUT_CLASS, 'sm:col-span-2')}>
                      <option value="minor">{prod?.minorUnitLabel || 'صغرى'}</option>
                      {prod?.majorUnitLabel ? (
                        <option value="major">{prod.majorUnitLabel} (×{prod.majorFactor})</option>
                      ) : null}
                    </select>
                    <input type="number" min={1} value={line.qtyText} onChange={(e) => updateDraftLine(setLines, idx, { qtyText: e.target.value })} placeholder="الكمية" className={cn(INPUT_CLASS, 'sm:col-span-2')} />
                    <input type="text" dir="ltr" value={line.unitCostText} onChange={(e) => updateDraftLine(setLines, idx, { unitCostText: e.target.value })} placeholder="التكلفة" className={cn(INPUT_CLASS, 'sm:col-span-2')} />
                    <Button type="button" variant="ghost" size="icon" disabled={lines.length === 1} onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))} className="sm:col-span-1 text-destructive">
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                  {factor > 1 && baseCost !== null ? (
                    <p className="text-xs text-muted-foreground">
                      تكلفة الوحدة الصغرى ({prod?.minorUnitLabel}): <strong dir="ltr">{formatMoney(baseCost, currencyLabel)}</strong>
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>

          <div className="grid gap-3 rounded-lg border border-border bg-muted/30 p-3 sm:grid-cols-4">
            <div className="space-y-1">
              <label className="text-xs">الخصم</label>
              <input type="text" dir="ltr" value={discountText} onChange={(e) => setDiscountText(e.target.value)} className={INPUT_CLASS} />
            </div>
            <div className="space-y-1">
              <label className="text-xs">مدفوع كاش</label>
              <input type="text" dir="ltr" value={paidCashText} onChange={(e) => setPaidCashText(e.target.value)} className={INPUT_CLASS} />
            </div>
            <div className="space-y-1">
              <label className="text-xs">مدفوع محفظة</label>
              <input type="text" dir="ltr" value={paidWalletText} onChange={(e) => setPaidWalletText(e.target.value)} className={INPUT_CLASS} />
            </div>
            {cardSafeEnabled ? (
              <div className="space-y-1">
                <label className="text-xs">مدفوع بطاقة</label>
                <input type="text" dir="ltr" value={paidCardText} onChange={(e) => setPaidCardText(e.target.value)} className={INPUT_CLASS} />
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/25 bg-accent/40 p-3 text-sm">
            <div>
              الإجمالي: <strong dir="ltr">{formatMoney(draftTotals.total, currencyLabel)}</strong>
              <span className="mr-3">المتبقي للمورد: <strong dir="ltr">{formatMoney(draftTotals.remaining, currencyLabel)}</strong></span>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => { setPaidCashText(moneyInput(draftTotals.total)); setPaidWalletText('0'); setPaidCardText('0'); }}>
              سداد كامل كاش
            </Button>
          </div>
          <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="ملاحظات اختيارية..." className={INPUT_CLASS} />
        </form>
      </Modal>

      {/* Purchase Detail Modal */}
      <Modal
        open={Boolean(selectedId)}
        onClose={() => setSelectedId(null)}
        title={detailQuery.data ? `فاتورة مشتريات ${detailQuery.data.purchaseNo}` : 'تفاصيل الفاتورة'}
        maxWidth="2xl"
        hideChromeOnPrint
        footer={
          detailQuery.data ? (
            <div className="no-print flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => window.print()}><Printer className="h-4 w-4" />طباعة</Button>
              {canManageReturns && !detailQuery.data.cancelledAt && detailQuery.data.items.some((i) => i.remainingReturnableQty > 0) ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    returnIdemKeyRef.current = createIdempotencyKey();
                    const init: Record<string, string> = {};
                    for (const item of detailQuery.data!.items) init[item.id] = '0';
                    setReturningPurchase(detailQuery.data!);
                    setReturnQtyMap(init);
                    setReturnDate(todayInputInTz(timezone));
                    setReturnSafeType('cash');
                    setReturnNotes('');
                    setReturnError(null);
                  }}
                >
                  <RotateCcw className="h-4 w-4" />
                  مرتجع توريد
                </Button>
              ) : null}
              {!detailQuery.data.cancelledAt ? (
                <Button variant="destructive" size="sm" onClick={() => { setCancelTarget({ kind: 'purchase', id: detailQuery.data!.id, label: detailQuery.data!.purchaseNo }); setCancelReason(''); setCancelError(null); }}>
                  <Ban className="h-4 w-4" />
                  إلغاء الفاتورة
                </Button>
              ) : null}
            </div>
          ) : null
        }
      >
        {detailQuery.isLoading ? (
          <p className="py-6 text-center text-sm text-muted-foreground">جاري التحميل...</p>
        ) : detailQuery.isError ? (
          <ErrorAlert message={detailQuery.error instanceof Error ? detailQuery.error.message : 'تعذر تحميل تفاصيل الفاتورة'} />
        ) : detailQuery.data ? (
          <div className="space-y-4">
            <div className="grid gap-2 text-sm sm:grid-cols-3">
              <div>المورد: <strong>{detailQuery.data.supplierNameSnapshot}</strong></div>
              <div>التاريخ: <strong dir="ltr">{displayDate(detailQuery.data.date)}</strong></div>
              <div>الحالة: {statusBadge(detailQuery.data)}</div>
            </div>
            <div className="overflow-x-auto print:overflow-visible rounded-lg border border-border">
              <table className="w-full text-right text-sm">
                <thead className="border-b border-border bg-muted/50 text-xs font-bold">
                  <tr>
                    <th className="px-3 py-2">الصنف</th>
                    <th className="px-3 py-2">الكمية</th>
                    <th className="px-3 py-2">المرتجع</th>
                    <th className="px-3 py-2">تكلفة الوحدة</th>
                    <th className="px-3 py-2">الإجمالي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {detailQuery.data.items.map((item) => (
                    <tr key={item.id}>
                      <td className="px-3 py-2">{item.productNameSnapshot}</td>
                      <td className="px-3 py-2">{item.qty} {item.unitLabelSnapshot}</td>
                      <td className="px-3 py-2">{item.returnedQty}</td>
                      <td className="px-3 py-2 tabular-nums" dir="ltr">{formatMoney(item.unitCost, currencyLabel)}</td>
                      <td className="px-3 py-2 font-bold tabular-nums" dir="ltr">{formatMoney(item.lineTotal, currencyLabel)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid gap-2 rounded-lg bg-muted/40 p-3 text-sm sm:grid-cols-3">
              <div>المجموع الفرعي: <strong dir="ltr">{formatMoney(detailQuery.data.subtotal, currencyLabel)}</strong></div>
              <div>الخصم: <strong dir="ltr">{formatMoney(detailQuery.data.discountAmount, currencyLabel)}</strong></div>
              <div>الإجمالي: <strong dir="ltr">{formatMoney(detailQuery.data.total, currencyLabel)}</strong></div>
              <div>المدفوع: <strong dir="ltr">{formatMoney(detailQuery.data.paidTotal, currencyLabel)}</strong></div>
              <div>المتبقي للمورد: <strong dir="ltr">{formatMoney(detailQuery.data.remainingAmount, currencyLabel)}</strong></div>
              {detailQuery.data.supplierInvoiceRef ? (
                <div>مرجع المورد: <strong dir="ltr">{detailQuery.data.supplierInvoiceRef}</strong></div>
              ) : null}
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Return From Purchase Modal */}
      <Modal
        open={Boolean(returningPurchase)}
        onClose={() => !createReturnMutation.isPending && setReturningPurchase(null)}
        title={`مرتجع توريد على فاتورة ${returningPurchase?.purchaseNo ?? ''}`}
        maxWidth="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setReturningPurchase(null)}>إلغاء</Button>
            <Button type="submit" form="pur-return-form" disabled={createReturnMutation.isPending}>اعتماد المرتجع</Button>
          </>
        }
      >
        <form id="pur-return-form" onSubmit={handleSubmitInvoiceReturn} className="space-y-3">
          {returnError ? <ErrorAlert message={returnError} /> : null}
          {returningPurchase?.items.map((item) => (
            <div key={item.id} className="flex items-center justify-between gap-3 rounded-lg border border-border p-2.5 text-sm">
              <div>
                <div className="font-bold">{item.productNameSnapshot}</div>
                <div className="text-xs text-muted-foreground">متاح للإرجاع: {item.remainingReturnableQty} {item.unitLabelSnapshot}</div>
              </div>
              <input type="number" min={0} max={item.remainingReturnableQty} value={returnQtyMap[item.id] ?? '0'} onChange={(e) => setReturnQtyMap((prev) => ({ ...prev, [item.id]: e.target.value }))} className="h-9 w-24 rounded-md border border-input px-2 text-center" />
            </div>
          ))}
          <div className="grid gap-3 sm:grid-cols-2">
            <input type="date" value={returnDate} onChange={(e) => setReturnDate(e.target.value)} className={INPUT_CLASS} required />
            <select value={returnSafeType} onChange={(e) => setReturnSafeType(e.target.value as SafeType)} className={INPUT_CLASS}>
              {availableSafes.map((s) => <option key={s} value={s}>استرداد نقدي إلى {SAFE_LABELS[s]}</option>)}
            </select>
          </div>
          <input type="text" value={returnNotes} onChange={(e) => setReturnNotes(e.target.value)} placeholder="ملاحظات..." className={INPUT_CLASS} />
        </form>
      </Modal>

      {/* Account Return Modal */}
      <Modal
        open={accReturnOpen}
        onClose={() => !createReturnMutation.isPending && setAccReturnOpen(false)}
        title="مرتجع توريد على الحساب"
        maxWidth="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setAccReturnOpen(false)}>إلغاء</Button>
            <Button type="submit" form="acc-pur-return-form" disabled={createReturnMutation.isPending}>اعتماد المرتجع</Button>
          </>
        }
      >
        <form id="acc-pur-return-form" onSubmit={handleSubmitAccountReturn} className="space-y-3">
          {accError ? <ErrorAlert message={accError} /> : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <select value={accSupplierId} onChange={(e) => setAccSupplierId(e.target.value)} className={INPUT_CLASS} required>
              <option value="">اختر المورد...</option>
              {(suppliersQuery.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <input type="date" value={accDate} onChange={(e) => setAccDate(e.target.value)} className={INPUT_CLASS} required />
          </div>
          {accLines.map((line, idx) => (
            <div key={idx} className="grid gap-2 sm:grid-cols-12">
              <select value={line.productId} onChange={(e) => updateDraftLine(setAccLines, idx, { productId: e.target.value })} className={cn(INPUT_CLASS, 'sm:col-span-6')}>
                <option value="">اختر الصنف...</option>
                {(productsQuery.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <input type="number" min={1} value={line.qtyText} onChange={(e) => updateDraftLine(setAccLines, idx, { qtyText: e.target.value })} className={cn(INPUT_CLASS, 'sm:col-span-3')} />
              <input type="text" dir="ltr" value={line.unitCostText} onChange={(e) => updateDraftLine(setAccLines, idx, { unitCostText: e.target.value })} placeholder="التكلفة" className={cn(INPUT_CLASS, 'sm:col-span-3')} />
            </div>
          ))}
          <select value={accSafeType} onChange={(e) => setAccSafeType(e.target.value as SafeType)} className={INPUT_CLASS}>
            {availableSafes.map((s) => <option key={s} value={s}>خزنة الاسترداد: {SAFE_LABELS[s]}</option>)}
          </select>
          <input type="text" value={accNotes} onChange={(e) => setAccNotes(e.target.value)} placeholder="ملاحظات..." className={INPUT_CLASS} />
        </form>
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
            <Button variant="destructive" disabled={cancelMutation.isPending} onClick={() => cancelTarget && cancelMutation.mutate({ ...cancelTarget, reason: cancelReason.trim() })}>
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
