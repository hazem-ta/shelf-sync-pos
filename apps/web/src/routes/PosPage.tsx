import {
  computeTaxAmount,
  DEFAULT_TIMEZONE,
  formatMoney,
  moneyInput,
  parseMoney,
  type PrintFormat,
  type ProductResponse,
  type SaleDetailResponse,
  todayInputInTz,
  type UnitType,
} from '@shelf-sync/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  AlertCircle,
  Barcode,
  Building2,
  Clock,
  LogIn,
  Minus,
  PauseCircle,
  PlayCircle,
  Plus,
  Printer,
  ShoppingCart,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { InvoicePrintSheet } from '@/components/pos/InvoicePrintSheet';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Modal } from '@/components/ui/modal';
import {
  createCustomer,
  createIdempotencyKey,
  createSale,
  fetchActiveShift,
  fetchCategories,
  fetchCustomers,
  fetchProducts,
  lookupProductByCode,
} from '@/lib/api';
import { useTenantSession } from '@/lib/tenant-session';
import { cn } from '@/lib/utils';

interface CartItem {
  productId: string;
  name: string;
  minorUnitLabel: string;
  majorUnitLabel: string | null;
  majorFactor: number | null;
  minorSellPrice: number;
  majorSellPrice: number | null;
  stockQty: number;
  unitType: UnitType;
  qty: number;
  unitPrice: number;
}

interface HeldCart {
  id: string;
  savedAt: string;
  customerId: string;
  discountText: string;
  notes: string;
  items: CartItem[];
}

const INPUT_CLASS =
  'flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function holdStorageKey(orgId: string): string {
  return `shelf-sync:held-carts:${orgId}`;
}

export function PosPage() {
  const { clerkConfigured, isSignedIn, orgId, getToken, tenantContext, isLoadingContext, can } =
    useTenantSession();
  const queryClient = useQueryClient();
  const scannerRef = useRef<HTMLInputElement>(null);

  const [scannerCode, setScannerCode] = useState('');
  const [scannerError, setScannerError] = useState<string | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [productSearch, setProductSearch] = useState('');

  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerId, setCustomerId] = useState('');
  const [discountText, setDiscountText] = useState('0');
  const [paidCashText, setPaidCashText] = useState('');
  const [paidWalletText, setPaidWalletText] = useState('0');
  const [paidCardText, setPaidCardText] = useState('0');
  const [autoFillCash, setAutoFillCash] = useState(true);
  const [notes, setNotes] = useState('');
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const checkoutIdemKeyRef = useRef<string>(createIdempotencyKey());

  const resetCheckoutIdemKey = useCallback(() => {
    checkoutIdemKeyRef.current = createIdempotencyKey();
  }, []);

  // Held carts
  const [heldCarts, setHeldCarts] = useState<HeldCart[]>([]);
  const [heldModalOpen, setHeldModalOpen] = useState(false);

  // Quick customer modal
  const [newCustomerOpen, setNewCustomerOpen] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustError, setNewCustError] = useState<string | null>(null);

  // Post-sale print receipt modal
  const [completedSale, setCompletedSale] = useState<SaleDetailResponse | null>(null);
  const [printFormat, setPrintFormat] = useState<PrintFormat>('thermal_80mm');

  const timezone = tenantContext?.settings.timezone || DEFAULT_TIMEZONE;
  const currencyLabel = tenantContext?.settings.currencyLabel || 'ج.م';
  const taxEnabled = Boolean(tenantContext?.settings.taxEnabled);
  const taxRateBps = tenantContext?.settings.taxRateBps ?? 0;
  const cardSafeEnabled = Boolean(tenantContext?.settings.cardSafeEnabled);
  const canSell = can('pos:sell');
  const sessionReady = Boolean(clerkConfigured && isSignedIn && orgId);

  useEffect(() => {
    if (tenantContext?.settings.printFormat) {
      setPrintFormat(tenantContext.settings.printFormat);
    }
  }, [tenantContext?.settings.printFormat]);

  useEffect(() => {
    if (!orgId) {
      setHeldCarts([]);
      return;
    }
    try {
      const raw = localStorage.getItem(holdStorageKey(orgId));
      setHeldCarts(raw ? (JSON.parse(raw) as HeldCart[]) : []);
    } catch {
      setHeldCarts([]);
    }
  }, [orgId]);

  const persistHeldCarts = useCallback(
    (next: HeldCart[]) => {
      setHeldCarts(next);
      if (orgId) {
        try {
          localStorage.setItem(holdStorageKey(orgId), JSON.stringify(next));
        } catch {
          // Ignore storage quota errors
        }
      }
    },
    [orgId],
  );

  const productsQuery = useQuery({
    queryKey: ['catalog', 'products', orgId, 'pos', { selectedCategoryId, productSearch }],
    queryFn: async () => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return fetchProducts(token, {
        categoryId: selectedCategoryId || undefined,
        search: productSearch.trim() || undefined,
      });
    },
    enabled: sessionReady && Boolean(tenantContext) && canSell,
  });

  const categoriesQuery = useQuery({
    queryKey: ['catalog', 'categories', orgId],
    queryFn: async () => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return fetchCategories(token);
    },
    enabled: sessionReady && Boolean(tenantContext) && canSell,
  });

  const customersQuery = useQuery({
    queryKey: ['parties', 'customer', orgId, 'pos-picker'],
    queryFn: async () => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return fetchCustomers(token);
    },
    enabled: sessionReady && Boolean(tenantContext) && canSell,
  });

  const activeShiftQuery = useQuery({
    queryKey: ['active-shift', orgId],
    queryFn: async () => {
      const token = await getToken();
      if (!token) return null;
      return fetchActiveShift(token);
    },
    enabled: sessionReady && Boolean(tenantContext) && canSell,
    refetchInterval: 60_000,
  });

  const addProductToCart = useCallback(
    (product: ProductResponse) => {
      setCheckoutError(null);
      setScannerError(null);
      if (product.stockQty <= 0) {
        setScannerError(`الصنف "${product.name}" غير متوفر بالمخزون حالياً.`);
        return;
      }
      resetCheckoutIdemKey();
      setCart((prev) => {
        const usedBase = prev
          .filter((i) => i.productId === product.id)
          .reduce(
            (sum, i) =>
              sum + i.qty * (i.unitType === 'major' ? (i.majorFactor ?? 1) : 1),
            0,
          );
        if (usedBase + 1 > product.stockQty) {
          setCheckoutError(
            `الكمية المطلوبة من "${product.name}" تتجاوز المخزون المتاح (${product.stockQty} ${product.minorUnitLabel}).`,
          );
          return prev;
        }
        const existingIdx = prev.findIndex(
          (i) => i.productId === product.id && i.unitType === 'minor',
        );
        if (existingIdx >= 0) {
          return prev.map((item, idx) =>
            idx === existingIdx ? { ...item, qty: item.qty + 1 } : item,
          );
        }
        return [
          ...prev,
          {
            productId: product.id,
            name: product.name,
            minorUnitLabel: product.minorUnitLabel,
            majorUnitLabel: product.majorUnitLabel,
            majorFactor: product.majorFactor,
            minorSellPrice: product.minorSellPrice,
            majorSellPrice: product.majorSellPrice,
            stockQty: product.stockQty,
            unitType: 'minor',
            qty: 1,
            unitPrice: product.minorSellPrice,
          },
        ];
      });
    },
    [resetCheckoutIdemKey],
  );

  const totals = useMemo(() => {
    const subtotal = cart.reduce((sum, item) => sum + item.qty * item.unitPrice, 0);
    const discount = parseMoney(discountText || '0') ?? 0;
    const taxable = Math.max(0, subtotal - discount);
    const tax = taxEnabled ? computeTaxAmount(taxable, taxRateBps) : 0;
    const total = taxable + tax;
    const paidCash = autoFillCash ? total : (parseMoney(paidCashText || '0') ?? 0);
    const paidWallet = parseMoney(paidWalletText || '0') ?? 0;
    const paidCard = parseMoney(paidCardText || '0') ?? 0;
    const paidTotal = paidCash + paidWallet + paidCard;
    return {
      subtotal,
      discount,
      tax,
      total,
      paidCash,
      paidWallet,
      paidCard,
      paidTotal,
      remaining: total - paidTotal,
    };
  }, [cart, discountText, taxEnabled, taxRateBps, autoFillCash, paidCashText, paidWalletText, paidCardText]);

  const saleMutation = useMutation({
    mutationFn: async () => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return createSale(
        token,
        {
          customerId: customerId || null,
          date: todayInputInTz(timezone),
          items: cart.map((item) => ({
            productId: item.productId,
            unitType: item.unitType,
            qty: item.qty,
            unitPrice: item.unitPrice,
          })),
          discountAmount: totals.discount,
          paidCash: totals.paidCash,
          paidWallet: totals.paidWallet,
          paidCard: totals.paidCard,
          notes: notes.trim(),
        },
        checkoutIdemKeyRef.current,
      );
    },
    onSuccess: async (created) => {
      resetCheckoutIdemKey();
      setCompletedSale(created);
      setCart([]);
      setCustomerId('');
      setDiscountText('0');
      setPaidCashText('');
      setPaidWalletText('0');
      setPaidCardText('0');
      setAutoFillCash(true);
      setNotes('');
      setCheckoutError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['catalog', 'products', orgId] }),
        queryClient.invalidateQueries({ queryKey: ['sales', orgId] }),
        queryClient.invalidateQueries({ queryKey: ['active-shift', orgId] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard-summary', orgId] }),
        queryClient.invalidateQueries({ queryKey: ['safes-summary', orgId] }),
        queryClient.invalidateQueries({ queryKey: ['parties', 'customer', orgId] }),
        queryClient.invalidateQueries({ queryKey: ['reports-overview', orgId] }),
      ]);
      scannerRef.current?.focus();
    },
    onError: (err) => {
      setCheckoutError(err instanceof Error ? err.message : 'تعذر إتمام البيع');
    },
  });

  const handleCheckout = useCallback(() => {
    if (saleMutation.isPending) return;
    setCheckoutError(null);
    if (cart.length === 0) {
      setCheckoutError('السلة فارغة. أضف صنفاً واحداً على الأقل.');
      return;
    }
    if (totals.discount > totals.subtotal) {
      setCheckoutError('الخصم لا يمكن أن يتجاوز المجموع الفرعي.');
      return;
    }
    if (totals.paidTotal > totals.total) {
      setCheckoutError('إجمالي المدفوع يتجاوز قيمة الفاتورة.');
      return;
    }
    if (totals.remaining > 0 && !customerId) {
      setCheckoutError('البيع الآجل يتطلب اختيار عميل.');
      return;
    }
    saleMutation.mutate();
  }, [cart.length, customerId, saleMutation, totals]);

  useEffect(() => {
    const anyModalOpen = heldModalOpen || newCustomerOpen || Boolean(completedSale);
    if (anyModalOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'F2') {
        e.preventDefault();
        scannerRef.current?.focus();
      } else if (e.key === 'F9') {
        e.preventDefault();
        handleCheckout();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCheckout, heldModalOpen, newCustomerOpen, completedSale]);

  async function handleBarcodeScan(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = scannerCode.trim();
    if (!code) return;
    setScannerError(null);
    try {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      const prod = await lookupProductByCode(token, code);
      addProductToCart(prod);
      setScannerCode('');
    } catch (err) {
      setScannerError(err instanceof Error ? err.message : 'لم يتم العثور على الصنف');
    }
  }

  function handleHoldCart() {
    if (cart.length === 0) return;
    const held: HeldCart = {
      id: createIdempotencyKey(),
      savedAt: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
      customerId,
      discountText,
      notes,
      items: cart,
    };
    persistHeldCarts([held, ...heldCarts]);
    setCart([]);
    setCustomerId('');
    setDiscountText('0');
    setNotes('');
    setAutoFillCash(true);
    setPaidCashText('');
    setPaidWalletText('0');
    setPaidCardText('0');
  }

  function handleResumeCart(held: HeldCart) {
    resetCheckoutIdemKey();
    setCart(held.items);
    setCustomerId(held.customerId);
    setDiscountText(held.discountText);
    setNotes(held.notes);
    setAutoFillCash(true);
    setPaidCashText('');
    setPaidWalletText('0');
    setPaidCardText('0');
    setCheckoutError(null);
    persistHeldCarts(heldCarts.filter((h) => h.id !== held.id));
    setHeldModalOpen(false);
  }

  const quickCustomerMutation = useMutation({
    mutationFn: async () => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return createCustomer(token, {
        name: newCustName.trim(),
        phone: newCustPhone.trim() || null,
        address: '',
        openingBalance: 0,
        notes: '',
      });
    },
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: ['parties', 'customer', orgId] });
      setCustomerId(created.id);
      setNewCustomerOpen(false);
      setNewCustName('');
      setNewCustPhone('');
      setNewCustError(null);
    },
    onError: (err) => setNewCustError(err instanceof Error ? err.message : 'تعذر إضافة العميل'),
  });

  if (!clerkConfigured || !isSignedIn || !orgId) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {!isSignedIn ? <LogIn className="h-5 w-5 text-primary" /> : <Building2 className="h-5 w-5 text-primary" />}
            نقطة البيع السريعة (POS)
          </CardTitle>
          <CardDescription>
            {!clerkConfigured
              ? 'أضف مفتاح VITE_CLERK_PUBLISHABLE_KEY لتفعيل المصادقة.'
              : !isSignedIn
                ? 'سجّل الدخول لبدء البيع.'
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

  if (tenantContext && !canSell) {
    return (
      <Card className="border-amber-200 bg-amber-50/40">
        <CardHeader>
          <CardTitle className="text-amber-900">صلاحية غير كافية</CardTitle>
          <CardDescription className="text-amber-800">لا تملك صلاحية البيع في نقطة البيع.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const products = productsQuery.data ?? [];
  const categories = categoriesQuery.data ?? [];
  const activeShift = activeShiftQuery.data;

  return (
    <div className="space-y-4">
      {/* Top POS Bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-3 shadow-sm">
        <form onSubmit={handleBarcodeScan} className="flex flex-1 min-w-[240px] items-center gap-2">
          <div className="relative flex-1">
            <Barcode className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              ref={scannerRef}
              type="text"
              value={scannerCode}
              onChange={(e) => setScannerCode(e.target.value)}
              placeholder="امسح الباركود أو أدخل SKU ثم Enter (F2 للتركيز)..."
              className="flex h-10 w-full rounded-md border border-input bg-background pr-9 pl-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          <Button type="submit" variant="secondary" size="sm">إضافة</Button>
        </form>

        <div className="flex flex-wrap items-center gap-2">
          <Link to="/shifts">
            <Badge variant={activeShift ? 'success' : 'warning'} className="cursor-pointer gap-1 py-1.5 px-2.5">
              <Clock className="h-3.5 w-3.5" />
              {activeShift ? 'وردية مفتوحة' : 'افتح وردية'}
            </Badge>
          </Link>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setHeldModalOpen(true)}
          >
            <PlayCircle className="h-4 w-4" />
            المعلقة ({heldCarts.length})
          </Button>
        </div>
      </div>

      {scannerError ? (
        <div className="no-print flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {scannerError}
        </div>
      ) : null}

      {/* Main Split View */}
      <div className="no-print grid gap-4 lg:grid-cols-12">
        {/* Products Grid */}
        <section className="lg:col-span-7 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={productSearch}
              onChange={(e) => setProductSearch(e.target.value)}
              placeholder="ابحث باسم الصنف..."
              className="flex h-9 flex-1 min-w-[160px] rounded-md border border-input bg-card px-3 text-sm"
            />
            <Button
              size="sm"
              variant={selectedCategoryId === '' ? 'default' : 'outline'}
              onClick={() => setSelectedCategoryId('')}
            >
              الكل
            </Button>
            {categories.map((cat) => (
              <Button
                key={cat.id}
                size="sm"
                variant={selectedCategoryId === cat.id ? 'default' : 'outline'}
                onClick={() => setSelectedCategoryId(cat.id)}
              >
                {cat.name}
              </Button>
            ))}
          </div>

          {productsQuery.isLoading ? (
            <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">جاري تحميل الأصناف...</CardContent></Card>
          ) : productsQuery.isError ? (
            <Card>
              <CardContent className="p-5 text-sm text-destructive">
                تعذر تحميل الأصناف:{' '}
                {productsQuery.error instanceof Error ? productsQuery.error.message : 'خطأ غير معروف'}
              </CardContent>
            </Card>
          ) : products.length === 0 ? (
            <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">لا توجد أصناف مطابقة.</CardContent></Card>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
              {products.map((product) => {
                const outOfStock = product.stockQty <= 0;
                const lowStock = product.lowStockThreshold > 0 && product.stockQty <= product.lowStockThreshold;
                return (
                  <button
                    key={product.id}
                    type="button"
                    disabled={outOfStock}
                    onClick={() => addProductToCart(product)}
                    className={cn(
                      'flex flex-col justify-between rounded-xl border border-border bg-card p-3 text-right shadow-sm transition hover:border-primary hover:bg-accent/30',
                      outOfStock && 'cursor-not-allowed opacity-50',
                    )}
                  >
                    <div>
                      <div className="font-bold text-sm text-foreground line-clamp-2">{product.name}</div>
                      {product.company ? (
                        <div className="mt-0.5 text-xs text-muted-foreground">{product.company}</div>
                      ) : null}
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span className="font-bold text-sm text-primary tabular-nums" dir="ltr">
                        {formatMoney(product.minorSellPrice, currencyLabel)}
                      </span>
                      <Badge variant={outOfStock ? 'destructive' : lowStock ? 'warning' : 'secondary'} className="text-[10px]">
                        {product.stockQty} {product.minorUnitLabel}
                      </Badge>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Active Cart Panel */}
        <section className="lg:col-span-5">
          <Card className="sticky top-20 flex flex-col">
            <CardHeader className="pb-3 flex flex-row items-center justify-between space-y-0">
              <CardTitle className="flex items-center gap-2 text-base">
                <ShoppingCart className="h-4 w-4 text-primary" />
                سلة البيع ({cart.length})
              </CardTitle>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={cart.length === 0}
                onClick={handleHoldCart}
              >
                <PauseCircle className="h-3.5 w-3.5" />
                تعليق
              </Button>
            </CardHeader>

            <CardContent className="space-y-3">
              {checkoutError ? (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{checkoutError}</span>
                </div>
              ) : null}

              {/* Customer Row */}
              <div className="flex items-center gap-2">
                <select
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className={cn(INPUT_CLASS, 'h-9 flex-1 text-xs')}
                >
                  <option value="">عميل نقدي (افتراضي)</option>
                  {(customersQuery.data ?? []).map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-9 w-9 shrink-0"
                  title="عميل جديد"
                  onClick={() => {
                    setNewCustName('');
                    setNewCustPhone('');
                    setNewCustError(null);
                    setNewCustomerOpen(true);
                  }}
                >
                  <UserPlus className="h-4 w-4" />
                </Button>
              </div>

              {/* Cart Items */}
              <div className="max-h-64 overflow-y-auto space-y-2">
                {cart.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
                    اختر صنفاً من القائمة أو امسح الباركود لبدء الفاتورة
                  </div>
                ) : (
                  cart.map((item, idx) => (
                    <div key={`${item.productId}-${item.unitType}-${idx}`} className="rounded-lg border border-border bg-muted/20 p-2.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">{item.name}</div>
                          <div className="text-[11px] text-muted-foreground tabular-nums" dir="ltr">
                            {formatMoney(item.unitPrice, currencyLabel)}
                          </div>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-destructive"
                          onClick={() => setCart((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => {
                              resetCheckoutIdemKey();
                              setCart((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, qty: Math.max(1, it.qty - 1) } : it,
                                ),
                              );
                            }}
                          >
                            <Minus className="h-3 w-3" />
                          </Button>
                          <span className="w-8 text-center text-xs font-bold tabular-nums">{item.qty}</span>
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => {
                              setCheckoutError(null);
                              const factor = item.unitType === 'major' ? (item.majorFactor ?? 1) : 1;
                              const usedBase = cart
                                .filter((c) => c.productId === item.productId)
                                .reduce(
                                  (sum, c) =>
                                    sum + c.qty * (c.unitType === 'major' ? (c.majorFactor ?? 1) : 1),
                                  0,
                                );
                              if (usedBase + factor > item.stockQty) {
                                setCheckoutError(
                                  `الكمية المطلوبة من "${item.name}" تتجاوز المخزون المتاح (${item.stockQty} ${item.minorUnitLabel}).`,
                                );
                                return;
                              }
                              resetCheckoutIdemKey();
                              setCart((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, qty: it.qty + 1 } : it)),
                              );
                            }}
                          >
                            <Plus className="h-3 w-3" />
                          </Button>
                        </div>

                        {item.majorUnitLabel && item.majorFactor ? (
                          <select
                            value={item.unitType}
                            onChange={(e) => {
                              const nextType = e.target.value as UnitType;
                              setCheckoutError(null);
                              const currentFactor = item.unitType === 'major' ? (item.majorFactor ?? 1) : 1;
                              const nextFactor = nextType === 'major' ? (item.majorFactor ?? 1) : 1;
                              const otherBase = cart
                                .filter((c, i) => c.productId === item.productId && i !== idx)
                                .reduce(
                                  (sum, c) =>
                                    sum + c.qty * (c.unitType === 'major' ? (c.majorFactor ?? 1) : 1),
                                  0,
                                );
                              if (otherBase + item.qty * nextFactor > item.stockQty) {
                                setCheckoutError(
                                  `المخزون المتاح من "${item.name}" (${item.stockQty} ${item.minorUnitLabel}) لا يكفي للتبديل للوحدة المختارة.`,
                                );
                                return;
                              }
                              if (currentFactor === nextFactor) return;
                              resetCheckoutIdemKey();
                              setCart((prev) => {
                                const nextPrice =
                                  nextType === 'major'
                                    ? (item.majorSellPrice ?? item.minorSellPrice * (item.majorFactor ?? 1))
                                    : item.minorSellPrice;
                                const mergeIdx = prev.findIndex(
                                  (c, i) =>
                                    i !== idx &&
                                    c.productId === item.productId &&
                                    c.unitType === nextType,
                                );
                                if (mergeIdx >= 0) {
                                  return prev
                                    .map((it, i) =>
                                      i === mergeIdx ? { ...it, qty: it.qty + item.qty } : it,
                                    )
                                    .filter((_, i) => i !== idx);
                                }
                                return prev.map((it, i) =>
                                  i === idx
                                    ? { ...it, unitType: nextType, unitPrice: nextPrice }
                                    : it,
                                );
                              });
                            }}
                            className="h-7 rounded-md border border-input bg-background px-2 text-[11px]"
                          >
                            <option value="minor">{item.minorUnitLabel}</option>
                            <option value="major">{item.majorUnitLabel}</option>
                          </select>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">{item.minorUnitLabel}</span>
                        )}

                        <span className="text-xs font-bold tabular-nums" dir="ltr">
                          {formatMoney(item.qty * item.unitPrice, '')}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Discount & Payment */}
              <div className="space-y-2 border-t border-border pt-3 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-muted-foreground">الخصم</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={discountText}
                      onChange={(e) => setDiscountText(e.target.value)}
                      className={cn(INPUT_CLASS, 'h-8 mt-0.5 text-xs')}
                    />
                  </div>
                  <div>
                    <label className="text-muted-foreground">كاش</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={autoFillCash ? moneyInput(totals.total) : paidCashText}
                      onChange={(e) => {
                        setAutoFillCash(false);
                        setPaidCashText(e.target.value);
                      }}
                      className={cn(INPUT_CLASS, 'h-8 mt-0.5 text-xs')}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-muted-foreground">محفظة</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={paidWalletText}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (autoFillCash) {
                          const nextWallet = parseMoney(val || '0') ?? 0;
                          const currCard = parseMoney(paidCardText || '0') ?? 0;
                          setPaidCashText(moneyInput(Math.max(0, totals.total - nextWallet - currCard)));
                          setAutoFillCash(false);
                        }
                        resetCheckoutIdemKey();
                        setPaidWalletText(val);
                      }}
                      className={cn(INPUT_CLASS, 'h-8 mt-0.5 text-xs')}
                    />
                  </div>
                  {cardSafeEnabled ? (
                    <div>
                      <label className="text-muted-foreground">بطاقة</label>
                      <input
                        type="text"
                        dir="ltr"
                        value={paidCardText}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (autoFillCash) {
                            const nextCard = parseMoney(val || '0') ?? 0;
                            const currWallet = parseMoney(paidWalletText || '0') ?? 0;
                            setPaidCashText(moneyInput(Math.max(0, totals.total - currWallet - nextCard)));
                            setAutoFillCash(false);
                          }
                          resetCheckoutIdemKey();
                          setPaidCardText(val);
                        }}
                        className={cn(INPUT_CLASS, 'h-8 mt-0.5 text-xs')}
                      />
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Totals Summary */}
              <div className="rounded-lg border border-primary/25 bg-accent/40 p-3 space-y-1 text-sm">
                <div className="flex justify-between text-xs">
                  <span>المجموع الفرعي</span>
                  <span dir="ltr" className="tabular-nums">{formatMoney(totals.subtotal, currencyLabel)}</span>
                </div>
                {taxEnabled ? (
                  <div className="flex justify-between text-xs">
                    <span>ضريبة القيمة المضافة ({(taxRateBps / 100).toFixed(2)}%)</span>
                    <span dir="ltr" className="tabular-nums">{formatMoney(totals.tax, currencyLabel)}</span>
                  </div>
                ) : null}
                <div className="flex justify-between font-bold text-base border-t border-primary/20 pt-1">
                  <span>الإجمالي</span>
                  <span dir="ltr" className="tabular-nums text-primary">{formatMoney(totals.total, currencyLabel)}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span>المتبقي آجل</span>
                  <span dir="ltr" className={cn('tabular-nums font-bold', totals.remaining < 0 && 'text-destructive')}>
                    {formatMoney(totals.remaining, currencyLabel)}
                  </span>
                </div>
              </div>

              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  onClick={() => {
                    setAutoFillCash(true);
                    setPaidWalletText('0');
                    setPaidCardText('0');
                  }}
                >
                  كامل كاش
                </Button>
                <Button
                  type="button"
                  className="flex-[2]"
                  disabled={saleMutation.isPending || cart.length === 0}
                  onClick={handleCheckout}
                >
                  {saleMutation.isPending ? 'جاري الإصدار...' : 'إتمام البيع (F9)'}
                </Button>
              </div>
            </CardContent>
          </Card>
        </section>
      </div>

      {/* Held Carts Modal */}
      <Modal
        open={heldModalOpen}
        onClose={() => setHeldModalOpen(false)}
        title="الفواتير المعلقة"
        maxWidth="md"
      >
        {heldCarts.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">لا توجد فواتير معلقة حالياً.</p>
        ) : (
          <div className="space-y-2">
            {heldCarts.map((h) => (
              <div key={h.id} className="flex items-center justify-between rounded-lg border border-border p-3 text-sm">
                <div>
                  <div className="font-bold">{h.items.length} أصناف</div>
                  <div className="text-xs text-muted-foreground" dir="ltr">{h.savedAt}</div>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => handleResumeCart(h)}>استئناف</Button>
                  <Button size="sm" variant="ghost" className="text-destructive" onClick={() => persistHeldCarts(heldCarts.filter((x) => x.id !== h.id))}>حذف</Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Quick Customer Modal */}
      <Modal
        open={newCustomerOpen}
        onClose={() => setNewCustomerOpen(false)}
        title="إضافة عميل سريع"
        maxWidth="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setNewCustomerOpen(false)}>إلغاء</Button>
            <Button disabled={quickCustomerMutation.isPending || newCustName.trim().length < 2} onClick={() => quickCustomerMutation.mutate()}>
              حفظ
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {newCustError ? <p className="text-xs text-destructive">{newCustError}</p> : null}
          <input type="text" value={newCustName} onChange={(e) => setNewCustName(e.target.value)} placeholder="اسم العميل" className={INPUT_CLASS} />
          <input type="text" dir="ltr" value={newCustPhone} onChange={(e) => setNewCustPhone(e.target.value)} placeholder="رقم الهاتف (اختياري)" className={INPUT_CLASS} />
        </div>
      </Modal>

      {/* Post-Sale Print Receipt Modal */}
      <Modal
        open={Boolean(completedSale)}
        onClose={() => setCompletedSale(null)}
        title={completedSale ? `تم إصدار الفاتورة ${completedSale.invoiceNo}` : 'إيصال البيع'}
        maxWidth="2xl"
        hideChromeOnPrint
        footer={
          <div className="no-print flex flex-wrap items-center gap-2">
            <Button
              variant={printFormat === 'thermal_80mm' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setPrintFormat('thermal_80mm')}
            >
              إيصال حراري 80mm
            </Button>
            <Button
              variant={printFormat === 'a4' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setPrintFormat('a4')}
            >
              صفحة A4
            </Button>
            <Button size="sm" onClick={() => window.print()}>
              <Printer className="h-4 w-4" />
              طباعة الآن
            </Button>
            <Button variant="outline" size="sm" onClick={() => setCompletedSale(null)}>
              فاتورة جديدة
            </Button>
          </div>
        }
      >
        {completedSale ? (
          <InvoicePrintSheet
            sale={completedSale}
            format={printFormat}
            shopName={tenantContext?.settings.shopName || 'Shelf Sync POS'}
            shopAddress={tenantContext?.settings.shopAddress}
            shopPhone={tenantContext?.settings.shopPhone}
            logoUrl={tenantContext?.settings.logoUrl}
            currencyLabel={currencyLabel}
          />
        ) : null}
      </Modal>
    </div>
  );
}
