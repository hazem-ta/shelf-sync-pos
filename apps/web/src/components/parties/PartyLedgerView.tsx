import {
  DEFAULT_TIMEZONE,
  displayDate,
  formatMoney,
  isValidPhone,
  moneyInput,
  parseMoney,
  type PartyResponse,
  type PartyStatementEntry,
  type SafeType,
  todayInputInTz,
} from '@shelf-sync/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Ban,
  Building2,
  CreditCard,
  FileText,
  LogIn,
  Pencil,
  Phone,
  Plus,
  Printer,
  Search,
  Users,
  Wallet,
} from 'lucide-react';
import { type FormEvent, useMemo, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Modal } from '@/components/ui/modal';
import {
  cancelCustomerPayment,
  cancelSupplierPayment,
  createCustomer,
  createCustomerPayment,
  createIdempotencyKey,
  createSupplier,
  createSupplierPayment,
  fetchCustomerStatement,
  fetchCustomers,
  fetchSupplierStatement,
  fetchSuppliers,
  updateCustomer,
  updateSupplier,
} from '@/lib/api';
import { useTenantSession } from '@/lib/tenant-session';
import { cn } from '@/lib/utils';

export type PartyLedgerMode = 'customer' | 'supplier';

export interface PartyLedgerViewProps {
  mode: PartyLedgerMode;
}

interface ModeCopy {
  pluralTitle: string;
  singularTitle: string;
  subtitle: string;
  addLabel: string;
  totalBalanceLabel: string;
  paymentTitle: string;
  paymentActionLabel: string;
  directionLabel: string;
  openingBalanceLabel: string;
  statementTitle: string;
  emptyTitle: string;
  emptyDescription: string;
  searchPlaceholder: string;
  namePlaceholder: string;
}

const MODE_COPY: Record<PartyLedgerMode, ModeCopy> = {
  customer: {
    pluralTitle: 'العملاء',
    singularTitle: 'عميل',
    subtitle: 'دفتر حسابات العملاء، متابعة المديونيات، وتحصيل الدفعات الآجلة.',
    addLabel: 'إضافة عميل',
    totalBalanceLabel: 'إجمالي مديونيات العملاء',
    paymentTitle: 'تحصيل دفعة',
    paymentActionLabel: 'تحصيل',
    directionLabel: 'عليه',
    openingBalanceLabel: 'رصيد افتتاحي على العميل',
    statementTitle: 'كشف حساب عميل',
    emptyTitle: 'لا يوجد عملاء مطابقون للبحث',
    emptyDescription: 'أضف عميلاً جديداً أو عدّل فلاتر البحث لعرض السجلات.',
    searchPlaceholder: 'ابحث باسم العميل أو رقم الهاتف...',
    namePlaceholder: 'مثال: شركة الفتح للتجارة',
  },
  supplier: {
    pluralTitle: 'الموردين',
    singularTitle: 'مورد',
    subtitle: 'دفتر حسابات الموردين، متابعة المستحقات، وسداد الدفعات.',
    addLabel: 'إضافة مورد',
    totalBalanceLabel: 'إجمالي مستحقات الموردين',
    paymentTitle: 'سداد دفعة',
    paymentActionLabel: 'سداد',
    directionLabel: 'له',
    openingBalanceLabel: 'رصيد افتتاحي للمورد',
    statementTitle: 'كشف حساب مورد',
    emptyTitle: 'لا يوجد موردون مطابقون للبحث',
    emptyDescription: 'أضف مورداً جديداً أو عدّل فلاتر البحث لعرض السجلات.',
    searchPlaceholder: 'ابحث باسم المورد أو رقم الهاتف...',
    namePlaceholder: 'مثال: مؤسسة النور للتوريدات',
  },
};

const SAFE_LABELS: Record<SafeType, string> = {
  cash: 'خزنة الكاش',
  wallet: 'المحافظ الإلكترونية',
  card: 'خزنة البطاقات',
};

const STATEMENT_TYPE_META: Record<
  PartyStatementEntry['type'],
  { label: string; variant: 'default' | 'secondary' | 'outline' | 'warning' | 'success' }
> = {
  opening_balance: { label: 'رصيد افتتاحي', variant: 'outline' },
  payment: { label: 'دفعة', variant: 'success' },
  sale: { label: 'فاتورة بيع', variant: 'default' },
  purchase: { label: 'فاتورة مشتريات', variant: 'default' },
  sale_return: { label: 'مرتجع بيع', variant: 'warning' },
  purchase_return: { label: 'مرتجع توريد', variant: 'warning' },
};

const INPUT_CLASS =
  'flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function ErrorAlert({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
      <span>{message}</span>
    </div>
  );
}

export function PartyLedgerView({ mode }: PartyLedgerViewProps) {
  const copy = MODE_COPY[mode];
  const {
    clerkConfigured,
    isSignedIn,
    orgId,
    getToken,
    tenantContext,
    isLoadingContext,
    can,
  } = useTenantSession();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [hasBalanceOnly, setHasBalanceOnly] = useState(false);
  const [includeInactive, setIncludeInactive] = useState(false);

  // Add / Edit Party Modal state
  const [partyModalOpen, setPartyModalOpen] = useState(false);
  const [editingParty, setEditingParty] = useState<PartyResponse | null>(null);
  const [partyName, setPartyName] = useState('');
  const [partyPhone, setPartyPhone] = useState('');
  const [partyAddress, setPartyAddress] = useState('');
  const [partyNotes, setPartyNotes] = useState('');
  const [partyOpeningBalanceText, setPartyOpeningBalanceText] = useState('0.00');
  const [partyIsActive, setPartyIsActive] = useState(true);
  const [partyFormError, setPartyFormError] = useState<string | null>(null);

  // Payment Modal state
  const [paymentParty, setPaymentParty] = useState<PartyResponse | null>(null);
  const [paymentSafeType, setPaymentSafeType] = useState<SafeType>('cash');
  const [paymentAmountText, setPaymentAmountText] = useState('');
  const [paymentDate, setPaymentDate] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [paymentFormError, setPaymentFormError] = useState<string | null>(null);
  const paymentIdemKeyRef = useRef<string>(createIdempotencyKey());

  // Statement Modal state
  const [statementParty, setStatementParty] = useState<PartyResponse | null>(null);

  // Cancel Payment Modal state
  const [cancellingEntry, setCancellingEntry] = useState<PartyStatementEntry | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState<string | null>(null);

  const timezone = tenantContext?.settings.timezone || DEFAULT_TIMEZONE;
  const currencyLabel = tenantContext?.settings.currencyLabel || 'ج.م';
  const cardSafeEnabled = Boolean(tenantContext?.settings.cardSafeEnabled);

  const canManageParties = can('parties:manage');
  const canReadParties = can('parties:read');
  const canViewMode = mode === 'supplier' ? canManageParties : canReadParties;
  const canAddParty =
    mode === 'customer' ? canManageParties || can('pos:sell') : canManageParties;

  const sessionReady = Boolean(clerkConfigured && isSignedIn && orgId);

  const availableSafes = useMemo<SafeType[]>(
    () => (cardSafeEnabled ? ['cash', 'wallet', 'card'] : ['cash', 'wallet']),
    [cardSafeEnabled],
  );

  const partiesQuery = useQuery({
    queryKey: [
      'parties',
      mode,
      orgId,
      { search: search.trim(), hasBalanceOnly, includeInactive },
    ],
    queryFn: async () => {
      const token = await getToken();
      if (!token) {
        throw new Error('تعذر الحصول على رمز المصادقة. يرجى تسجيل الدخول مرة أخرى.');
      }
      const params = {
        search: search.trim() || undefined,
        hasBalanceOnly,
        includeInactive,
      };
      return mode === 'customer'
        ? fetchCustomers(token, params)
        : fetchSuppliers(token, params);
    },
    enabled: sessionReady && Boolean(tenantContext) && canViewMode,
  });

  const statementQuery = useQuery({
    queryKey: ['party-statement', mode, orgId, statementParty?.id ?? null],
    queryFn: async () => {
      if (!statementParty) {
        throw new Error('لم يتم تحديد الحساب المطلوب');
      }
      const token = await getToken();
      if (!token) {
        throw new Error('تعذر الحصول على رمز المصادقة. يرجى تسجيل الدخول مرة أخرى.');
      }
      return mode === 'customer'
        ? fetchCustomerStatement(token, statementParty.id)
        : fetchSupplierStatement(token, statementParty.id);
    },
    enabled: sessionReady && Boolean(statementParty),
  });

  async function invalidateLedgerQueries(partyId?: string) {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['parties', mode, orgId] }),
      ...(partyId
        ? [
            queryClient.invalidateQueries({
              queryKey: ['party-statement', mode, orgId, partyId],
            }),
          ]
        : []),
      queryClient.invalidateQueries({ queryKey: ['safes-summary', orgId] }),
      queryClient.invalidateQueries({ queryKey: ['active-shift', orgId] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary', orgId] }),
      queryClient.invalidateQueries({ queryKey: ['reports-overview', orgId] }),
    ]);
  }

  const savePartyMutation = useMutation({
    mutationFn: async (payload: {
      modeType: 'create' | 'edit';
      id?: string;
      name: string;
      phone: string | null;
      address: string;
      notes: string;
      openingBalance?: number;
      isActive?: boolean;
    }) => {
      const token = await getToken();
      if (!token) {
        throw new Error('تعذر الحصول على رمز المصادقة. يرجى تسجيل الدخول مرة أخرى.');
      }
      if (payload.modeType === 'create') {
        const input = {
          name: payload.name,
          phone: payload.phone,
          address: payload.address,
          notes: payload.notes,
          openingBalance: payload.openingBalance ?? 0,
        };
        return mode === 'customer' ? createCustomer(token, input) : createSupplier(token, input);
      }
      const updateInput = {
        name: payload.name,
        phone: payload.phone,
        address: payload.address,
        notes: payload.notes,
        isActive: payload.isActive,
        ...(payload.openingBalance !== undefined
          ? { openingBalance: payload.openingBalance }
          : {}),
      };
      return mode === 'customer'
        ? updateCustomer(token, payload.id!, updateInput)
        : updateSupplier(token, payload.id!, updateInput);
    },
    onSuccess: async (saved) => {
      await invalidateLedgerQueries(saved.id);
      setPartyModalOpen(false);
      setEditingParty(null);
      setPartyFormError(null);
    },
    onError: (err) => {
      setPartyFormError(err instanceof Error ? err.message : 'تعذر حفظ البيانات');
    },
  });

  const paymentMutation = useMutation({
    mutationFn: async (payload: {
      partyId: string;
      safeType: SafeType;
      amount: number;
      date: string;
      notes: string;
      idempotencyKey: string;
    }) => {
      const token = await getToken();
      if (!token) {
        throw new Error('تعذر الحصول على رمز المصادقة. يرجى تسجيل الدخول مرة أخرى.');
      }
      const input = {
        safeType: payload.safeType,
        amount: payload.amount,
        date: payload.date,
        notes: payload.notes,
      };
      return mode === 'customer'
        ? createCustomerPayment(token, payload.partyId, input, payload.idempotencyKey)
        : createSupplierPayment(token, payload.partyId, input, payload.idempotencyKey);
    },
    onSuccess: async (result) => {
      paymentIdemKeyRef.current = createIdempotencyKey();
      await invalidateLedgerQueries(result.payment.partyId);
      setPaymentParty(null);
      setPaymentFormError(null);
    },
    onError: (err) => {
      setPaymentFormError(err instanceof Error ? err.message : 'تعذر تسجيل الدفعة');
    },
  });

  const cancelPaymentMutation = useMutation({
    mutationFn: async (payload: { partyId: string; paymentId: string; reason: string }) => {
      const token = await getToken();
      if (!token) {
        throw new Error('تعذر الحصول على رمز المصادقة. يرجى تسجيل الدخول مرة أخرى.');
      }
      return mode === 'customer'
        ? cancelCustomerPayment(token, payload.partyId, payload.paymentId, {
            reason: payload.reason,
          })
        : cancelSupplierPayment(token, payload.partyId, payload.paymentId, {
            reason: payload.reason,
          });
    },
    onSuccess: async (result) => {
      await invalidateLedgerQueries(result.payment.partyId);
      setCancellingEntry(null);
      setCancelReason('');
      setCancelError(null);
    },
    onError: (err) => {
      setCancelError(err instanceof Error ? err.message : 'تعذر إلغاء الدفعة');
    },
  });

  function openCreateModal() {
    setEditingParty(null);
    setPartyName('');
    setPartyPhone('');
    setPartyAddress('');
    setPartyNotes('');
    setPartyOpeningBalanceText('0.00');
    setPartyIsActive(true);
    setPartyFormError(null);
    setPartyModalOpen(true);
  }

  function openEditModal(party: PartyResponse) {
    setEditingParty(party);
    setPartyName(party.name);
    setPartyPhone(party.phone ?? '');
    setPartyAddress(party.address);
    setPartyNotes(party.notes);
    setPartyOpeningBalanceText(moneyInput(party.openingBalance));
    setPartyIsActive(party.isActive);
    setPartyFormError(null);
    setPartyModalOpen(true);
  }

  function openPaymentModal(party: PartyResponse) {
    paymentIdemKeyRef.current = createIdempotencyKey();
    setPaymentParty(party);
    setPaymentSafeType('cash');
    setPaymentAmountText('');
    setPaymentDate(todayInputInTz(timezone));
    setPaymentNotes('');
    setPaymentFormError(null);
  }

  function handleSaveParty(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPartyFormError(null);

    const trimmedName = partyName.trim();
    if (trimmedName.length < 2) {
      setPartyFormError('الاسم مطلوب ويجب أن يتكون من حرفين على الأقل.');
      return;
    }

    const trimmedPhone = partyPhone.trim();
    if (trimmedPhone && !isValidPhone(trimmedPhone)) {
      setPartyFormError('رقم الهاتف غير صالح (يجب أن يتكون من 7 إلى 15 رقماً).');
      return;
    }

    let openingBalance = 0;
    if (canManageParties) {
      const normalizedOpening = partyOpeningBalanceText.trim() || '0';
      const parsedOpening = parseMoney(normalizedOpening);
      if (parsedOpening === null || parsedOpening < 0) {
        setPartyFormError('الرصيد الافتتاحي غير صالح (يرجى إدخال مبلغ صحيح غير سالب).');
        return;
      }
      openingBalance = parsedOpening;
    }

    if (editingParty) {
      savePartyMutation.mutate({
        modeType: 'edit',
        id: editingParty.id,
        name: trimmedName,
        phone: trimmedPhone ? trimmedPhone : null,
        address: partyAddress.trim(),
        notes: partyNotes.trim(),
        openingBalance: canManageParties ? openingBalance : undefined,
        isActive: partyIsActive,
      });
      return;
    }

    savePartyMutation.mutate({
      modeType: 'create',
      name: trimmedName,
      phone: trimmedPhone ? trimmedPhone : null,
      address: partyAddress.trim(),
      notes: partyNotes.trim(),
      openingBalance: canManageParties ? openingBalance : 0,
    });
  }

  function handleSubmitPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!paymentParty || paymentMutation.isPending) {
      return;
    }
    setPaymentFormError(null);

    const parsedAmount = parseMoney(paymentAmountText);
    if (parsedAmount === null || parsedAmount <= 0) {
      setPaymentFormError('يرجى إدخال مبلغ صحيح أكبر من صفر.');
      return;
    }
    if (parsedAmount > paymentParty.currentBalance) {
      setPaymentFormError('المبلغ المدخل يتجاوز الرصيد المستحق حالياً.');
      return;
    }
    if (!paymentDate) {
      setPaymentFormError('يرجى تحديد تاريخ الدفعة.');
      return;
    }
    if (!availableSafes.includes(paymentSafeType)) {
      setPaymentFormError('الخزنة المختارة غير مفعلة حالياً.');
      return;
    }

    paymentMutation.mutate({
      partyId: paymentParty.id,
      safeType: paymentSafeType,
      amount: parsedAmount,
      date: paymentDate,
      notes: paymentNotes.trim(),
      idempotencyKey: paymentIdemKeyRef.current,
    });
  }

  function handleConfirmCancelPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!statementParty || !cancellingEntry || cancelPaymentMutation.isPending) {
      return;
    }
    setCancelError(null);
    cancelPaymentMutation.mutate({
      partyId: statementParty.id,
      paymentId: cancellingEntry.id,
      reason: cancelReason.trim(),
    });
  }

  if (!clerkConfigured) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {mode === 'customer' ? (
              <Users className="h-5 w-5 text-primary" />
            ) : (
              <Building2 className="h-5 w-5 text-primary" />
            )}
            {copy.pluralTitle}
          </CardTitle>
          <CardDescription>
            خدمة المصادقة غير مهيأة في هذه البيئة لعرض دفتر الحسابات.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            أضف مفتاح <code dir="ltr">VITE_CLERK_PUBLISHABLE_KEY</code> ثم سجّل الدخول للوصول إلى
            بيانات المتجر.
          </p>
          <Link to="/" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            العودة للرئيسية
          </Link>
        </CardContent>
      </Card>
    );
  }

  if (!isSignedIn) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <LogIn className="h-5 w-5 text-primary" />
            يلزم تسجيل الدخول
          </CardTitle>
          <CardDescription>
            سجّل الدخول بحسابك للوصول إلى سجلات {copy.pluralTitle} وكشوف الحسابات.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link to="/sign-in" className={buttonVariants({ size: 'sm' })}>
            <LogIn className="h-4 w-4" />
            تسجيل الدخول
          </Link>
        </CardContent>
      </Card>
    );
  }

  if (!orgId) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-primary" />
            اختر المتجر للمتابعة
          </CardTitle>
          <CardDescription>
            يرجى اختيار مؤسسة/متجر من مبدّل المتاجر في الشريط العلوي لعرض بيانات {copy.pluralTitle}.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link to="/onboarding" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            إعداد متجر جديد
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

  if (tenantContext && !canViewMode) {
    return (
      <Card className="border-amber-200 bg-amber-50/40">
        <CardHeader>
          <CardTitle className="text-amber-900">صلاحية غير كافية</CardTitle>
          <CardDescription className="text-amber-800">
            لا تملك الصلاحية المطلوبة لعرض صفحة {copy.pluralTitle}. تواصل مع مالك المتجر لتعديل
            دورك.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const parties = partiesQuery.data ?? [];
  const totalBalance = parties.reduce((sum, party) => sum + party.currentBalance, 0);
  const withBalanceCount = parties.filter((party) => party.currentBalance > 0).length;

  return (
    <div className="space-y-6">
      {/* Ledger Header & KPIs */}
      <section className="no-print rounded-xl border border-border bg-card p-5 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                {mode === 'customer' ? (
                  <Users className="h-5 w-5" />
                ) : (
                  <Building2 className="h-5 w-5" />
                )}
              </span>
              <h2 className="text-xl font-bold text-foreground sm:text-2xl">{copy.pluralTitle}</h2>
            </div>
            <p className="text-sm text-muted-foreground">{copy.subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-xl border border-primary/25 bg-accent/50 px-4 py-2.5">
              <p className="text-xs font-medium text-accent-foreground">{copy.totalBalanceLabel}</p>
              <p
                className="mt-0.5 text-lg font-bold text-primary tabular-nums"
                dir="ltr"
              >
                {formatMoney(totalBalance, currencyLabel)}
              </p>
            </div>

            <div className="rounded-xl border border-border bg-muted/40 px-4 py-2.5">
              <p className="text-xs text-muted-foreground">عدد السجلات / بأرصدة</p>
              <p className="mt-0.5 text-lg font-bold text-foreground tabular-nums">
                {parties.length}{' '}
                <span className="text-xs font-normal text-muted-foreground">
                  ({withBalanceCount} برصيد)
                </span>
              </p>
            </div>

            {canAddParty ? (
              <Button onClick={openCreateModal} size="default">
                <Plus className="h-4 w-4" />
                {copy.addLabel}
              </Button>
            ) : null}
          </div>
        </div>
      </section>

      {/* Filters */}
      <Card className="no-print">
        <CardContent className="p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={copy.searchPlaceholder}
                aria-label={copy.searchPlaceholder}
                className="flex h-10 w-full rounded-md border border-input bg-background pr-9 pl-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>

            <div className="flex flex-wrap items-center gap-4 text-sm">
              <label className="flex cursor-pointer items-center gap-2 font-medium text-foreground">
                <input
                  type="checkbox"
                  checked={hasBalanceOnly}
                  onChange={(e) => setHasBalanceOnly(e.target.checked)}
                  className="h-4 w-4 accent-primary cursor-pointer"
                />
                <span>لديهم رصيد فقط</span>
              </label>

              <label className="flex cursor-pointer items-center gap-2 font-medium text-foreground">
                <input
                  type="checkbox"
                  checked={includeInactive}
                  onChange={(e) => setIncludeInactive(e.target.checked)}
                  className="h-4 w-4 accent-primary cursor-pointer"
                />
                <span>عرض المعطلين</span>
              </label>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Ledger Table */}
      <Card className="no-print overflow-hidden">
        {partiesQuery.isLoading ? (
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            جاري تحميل سجل {copy.pluralTitle}...
          </CardContent>
        ) : partiesQuery.isError ? (
          <CardContent className="p-5 space-y-3">
            <ErrorAlert
              message={
                partiesQuery.error instanceof Error
                  ? partiesQuery.error.message
                  : 'تعذر تحميل البيانات'
              }
            />
            <Button variant="outline" size="sm" onClick={() => partiesQuery.refetch()}>
              إعادة المحاولة
            </Button>
          </CardContent>
        ) : parties.length === 0 ? (
          <CardContent className="py-12 text-center space-y-2">
            <p className="text-base font-bold text-foreground">{copy.emptyTitle}</p>
            <p className="text-sm text-muted-foreground">{copy.emptyDescription}</p>
            {canAddParty ? (
              <div className="pt-2">
                <Button variant="outline" size="sm" onClick={openCreateModal}>
                  <Plus className="h-4 w-4" />
                  {copy.addLabel}
                </Button>
              </div>
            ) : null}
          </CardContent>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs font-bold text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">الاسم</th>
                  <th className="px-4 py-3">الهاتف</th>
                  <th className="px-4 py-3">العنوان</th>
                  <th className="px-4 py-3">الرصيد الحالي</th>
                  <th className="px-4 py-3">الحالة</th>
                  <th className="px-4 py-3 text-left">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {parties.map((party) => {
                  const hasBalance = party.currentBalance > 0;
                  return (
                    <tr
                      key={party.id}
                      className={cn(
                        'transition-colors hover:bg-muted/30',
                        !party.isActive && 'opacity-70 bg-muted/20',
                      )}
                    >
                      <td className="px-4 py-3 font-bold text-foreground">
                        <div>{party.name}</div>
                        {party.notes ? (
                          <div className="mt-0.5 text-xs font-normal text-muted-foreground line-clamp-1">
                            {party.notes}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground tabular-nums">
                        {party.phone ? (
                          <span dir="ltr" className="inline-flex items-center gap-1">
                            <Phone className="h-3.5 w-3.5 text-muted-foreground/70" />
                            {party.phone}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {party.address || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span
                            dir="ltr"
                            className={cn(
                              'inline-flex items-center rounded-md px-2 py-0.5 font-bold tabular-nums',
                              hasBalance
                                ? 'border border-amber-200 bg-amber-50 text-amber-900'
                                : 'text-foreground',
                            )}
                          >
                            {formatMoney(party.currentBalance, currencyLabel)}
                          </span>
                          {hasBalance ? (
                            <span className="text-xs font-medium text-amber-800">
                              {copy.directionLabel}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={party.isActive ? 'success' : 'secondary'}>
                          {party.isActive ? 'نشط' : 'معطل'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setStatementParty(party)}
                          >
                            <FileText className="h-3.5 w-3.5" />
                            كشف حساب
                          </Button>

                          {canManageParties && hasBalance ? (
                            <Button
                              variant="default"
                              size="sm"
                              onClick={() => openPaymentModal(party)}
                            >
                              {mode === 'customer' ? (
                                <ArrowDownLeft className="h-3.5 w-3.5" />
                              ) : (
                                <ArrowUpRight className="h-3.5 w-3.5" />
                              )}
                              {copy.paymentActionLabel}
                            </Button>
                          ) : null}

                          {canManageParties ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => openEditModal(party)}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              تعديل
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Add / Edit Party Modal */}
      <Modal
        open={partyModalOpen}
        onClose={() => {
          if (!savePartyMutation.isPending) {
            setPartyModalOpen(false);
          }
        }}
        title={editingParty ? `تعديل بيانات ${copy.singularTitle}` : copy.addLabel}
        description={
          editingParty
            ? 'تحديث بيانات الاتصال والحالة في سجل الحساب.'
            : `إضافة ${copy.singularTitle} جديد إلى دليل الحسابات.`
        }
        maxWidth="lg"
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => setPartyModalOpen(false)}
              disabled={savePartyMutation.isPending}
            >
              إلغاء
            </Button>
            <Button
              type="submit"
              form="party-form"
              disabled={savePartyMutation.isPending}
            >
              {savePartyMutation.isPending ? 'جاري الحفظ...' : 'حفظ البيانات'}
            </Button>
          </>
        }
      >
        <form id="party-form" onSubmit={handleSaveParty} className="space-y-4">
          {partyFormError ? <ErrorAlert message={partyFormError} /> : null}

          <div className="space-y-1.5">
            <label htmlFor="partyName" className="block text-sm font-medium text-foreground">
              الاسم <span className="text-destructive">*</span>
            </label>
            <input
              id="partyName"
              type="text"
              required
              minLength={2}
              maxLength={140}
              value={partyName}
              onChange={(e) => setPartyName(e.target.value)}
              placeholder={copy.namePlaceholder}
              className={INPUT_CLASS}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="partyPhone" className="block text-sm font-medium text-foreground">
                رقم الهاتف
              </label>
              <input
                id="partyPhone"
                type="tel"
                dir="ltr"
                maxLength={32}
                value={partyPhone}
                onChange={(e) => setPartyPhone(e.target.value)}
                placeholder="01012345678"
                className={cn(INPUT_CLASS, 'text-right tabular-nums')}
              />
            </div>

            {canManageParties ? (
              <div className="space-y-1.5">
                <label
                  htmlFor="partyOpeningBalance"
                  className="block text-sm font-medium text-foreground"
                >
                  {copy.openingBalanceLabel} ({currencyLabel})
                </label>
                <input
                  id="partyOpeningBalance"
                  type="text"
                  inputMode="decimal"
                  dir="ltr"
                  value={partyOpeningBalanceText}
                  onChange={(e) => setPartyOpeningBalanceText(e.target.value)}
                  placeholder="0.00"
                  className={cn(INPUT_CLASS, 'text-right tabular-nums')}
                />
              </div>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="partyAddress" className="block text-sm font-medium text-foreground">
              العنوان
            </label>
            <input
              id="partyAddress"
              type="text"
              maxLength={240}
              value={partyAddress}
              onChange={(e) => setPartyAddress(e.target.value)}
              placeholder="المدينة، الشارع"
              className={INPUT_CLASS}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="partyNotes" className="block text-sm font-medium text-foreground">
              ملاحظات
            </label>
            <textarea
              id="partyNotes"
              rows={2}
              maxLength={500}
              value={partyNotes}
              onChange={(e) => setPartyNotes(e.target.value)}
              placeholder="ملاحظات إضافية..."
              className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          {editingParty ? (
            <label className="flex cursor-pointer items-center justify-between rounded-lg border border-border bg-muted/30 px-3.5 py-2.5">
              <div>
                <span className="block text-sm font-bold text-foreground">الحساب نشط</span>
                <span className="block text-xs text-muted-foreground">
                  إيقاف التفعيل يخفي السجل من القوائم الافتراضية دون حذف التاريخ المالي.
                </span>
              </div>
              <input
                type="checkbox"
                checked={partyIsActive}
                onChange={(e) => setPartyIsActive(e.target.checked)}
                className="h-4 w-4 accent-primary cursor-pointer"
              />
            </label>
          ) : null}
        </form>
      </Modal>

      {/* Payment Modal */}
      <Modal
        open={Boolean(paymentParty)}
        onClose={() => {
          if (!paymentMutation.isPending) {
            setPaymentParty(null);
          }
        }}
        title={copy.paymentTitle}
        description={
          paymentParty
            ? `${paymentParty.name} — الرصيد الحالي: ${formatMoney(paymentParty.currentBalance, currencyLabel)} (${copy.directionLabel})`
            : undefined
        }
        maxWidth="md"
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => setPaymentParty(null)}
              disabled={paymentMutation.isPending}
            >
              إلغاء
            </Button>
            <Button
              type="submit"
              form="party-payment-form"
              disabled={paymentMutation.isPending}
            >
              {paymentMutation.isPending ? 'جاري التسجيل...' : copy.paymentTitle}
            </Button>
          </>
        }
      >
        {paymentParty ? (
          <form id="party-payment-form" onSubmit={handleSubmitPayment} className="space-y-4">
            {paymentFormError ? <ErrorAlert message={paymentFormError} /> : null}

            <div className="rounded-lg border border-primary/25 bg-accent/40 p-3 flex items-center justify-between">
              <span className="text-xs font-medium text-accent-foreground">
                الرصيد المستحق ({copy.directionLabel})
              </span>
              <span className="text-base font-bold text-primary tabular-nums" dir="ltr">
                {formatMoney(paymentParty.currentBalance, currencyLabel)}
              </span>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="paymentSafe" className="block text-sm font-medium text-foreground">
                الخزنة
              </label>
              <select
                id="paymentSafe"
                value={paymentSafeType}
                onChange={(e) => setPaymentSafeType(e.target.value as SafeType)}
                className={INPUT_CLASS}
              >
                {availableSafes.map((safe) => (
                  <option key={safe} value={safe}>
                    {SAFE_LABELS[safe]}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="paymentAmount"
                    className="block text-sm font-medium text-foreground"
                  >
                    المبلغ ({currencyLabel}) <span className="text-destructive">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setPaymentAmountText(moneyInput(paymentParty.currentBalance))}
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    كامل الرصيد
                  </button>
                </div>
                <input
                  id="paymentAmount"
                  type="text"
                  inputMode="decimal"
                  required
                  dir="ltr"
                  value={paymentAmountText}
                  onChange={(e) => setPaymentAmountText(e.target.value)}
                  placeholder="0.00"
                  className={cn(INPUT_CLASS, 'text-right tabular-nums')}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="paymentDate" className="block text-sm font-medium text-foreground">
                  التاريخ <span className="text-destructive">*</span>
                </label>
                <input
                  id="paymentDate"
                  type="date"
                  required
                  dir="ltr"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className={cn(INPUT_CLASS, 'text-right tabular-nums')}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="paymentNotes" className="block text-sm font-medium text-foreground">
                ملاحظات
              </label>
              <input
                id="paymentNotes"
                type="text"
                maxLength={400}
                value={paymentNotes}
                onChange={(e) => setPaymentNotes(e.target.value)}
                placeholder="رقم إيصال أو مرجع التحويل..."
                className={INPUT_CLASS}
              />
            </div>
          </form>
        ) : null}
      </Modal>

      {/* Statement Modal (Printable A4) */}
      <Modal
        open={Boolean(statementParty)}
        onClose={() => {
          setStatementParty(null);
          setCancellingEntry(null);
        }}
        title={copy.statementTitle}
        description={statementParty?.name}
        maxWidth="4xl"
        hideChromeOnPrint
        footer={
          <>
            <Button variant="outline" onClick={() => setStatementParty(null)}>
              إغلاق
            </Button>
            <Button onClick={() => window.print()}>
              <Printer className="h-4 w-4" />
              طباعة كشف الحساب
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3.5 py-2.5">
            <span className="text-xs text-muted-foreground">
              كشف حساب تفصيلي مرتب زمنياً بجميع الأرصدة الافتتاحية والدفعات.
            </span>
            <Button size="sm" variant="outline" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5" />
              طباعة كشف الحساب
            </Button>
          </div>

          {/* Printable Header */}
          <div className="rounded-xl border border-border bg-background/60 p-4 print:border-foreground/30 print:bg-white">
            <div className="flex flex-col gap-4 border-b border-border pb-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-3">
                {tenantContext?.settings.logoUrl ? (
                  <img
                    src={tenantContext.settings.logoUrl}
                    alt={tenantContext.settings.shopName || 'شعار المتجر'}
                    className="h-14 w-14 rounded-lg border border-border object-cover"
                  />
                ) : null}
                <div className="space-y-0.5">
                  <h4 className="text-lg font-bold text-foreground">
                    {tenantContext?.settings.shopName || tenantContext?.tenant.name || 'المتجر'}
                  </h4>
                  {tenantContext?.settings.shopPhone ? (
                    <p className="text-xs text-muted-foreground tabular-nums" dir="ltr">
                      {tenantContext.settings.shopPhone}
                    </p>
                  ) : null}
                  {tenantContext?.settings.shopAddress ? (
                    <p className="text-xs text-muted-foreground">
                      {tenantContext.settings.shopAddress}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="space-y-1 text-right sm:text-left">
                <Badge variant="outline" className="font-bold">
                  {copy.statementTitle}
                </Badge>
                <p className="text-xs text-muted-foreground">
                  تاريخ الطباعة:{' '}
                  <span dir="ltr" className="tabular-nums font-medium text-foreground">
                    {displayDate(todayInputInTz(timezone))}
                  </span>
                </p>
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div>
                <p className="text-xs text-muted-foreground">اسم ال{copy.singularTitle}</p>
                <p className="font-bold text-foreground">
                  {statementQuery.data?.party.name ?? statementParty?.name}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">رقم الهاتف</p>
                <p className="font-medium text-foreground tabular-nums" dir="ltr">
                  {(statementQuery.data?.party.phone ?? statementParty?.phone) || '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">
                  الرصيد الحالي ({copy.directionLabel})
                </p>
                <p className="text-base font-bold text-primary tabular-nums" dir="ltr">
                  {formatMoney(
                    statementQuery.data?.party.currentBalance ??
                      statementParty?.currentBalance ??
                      0,
                    currencyLabel,
                  )}
                </p>
              </div>
            </div>
          </div>

          {statementQuery.isLoading ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              جاري تحميل كشف الحساب...
            </div>
          ) : statementQuery.isError ? (
            <ErrorAlert
              message={
                statementQuery.error instanceof Error
                  ? statementQuery.error.message
                  : 'تعذر تحميل كشف الحساب'
              }
            />
          ) : !statementQuery.data || statementQuery.data.entries.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
              لا توجد حركات مسجلة في كشف الحساب حتى الآن.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-right text-xs sm:text-sm">
                <thead className="border-b border-border bg-muted/50 text-xs font-bold text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2.5">التاريخ</th>
                    <th className="px-3 py-2.5">البيان</th>
                    <th className="px-3 py-2.5">الخزنة</th>
                    <th className="px-3 py-2.5">مدين</th>
                    <th className="px-3 py-2.5">دائن</th>
                    <th className="px-3 py-2.5">الرصيد التراكمي</th>
                    <th className="px-3 py-2.5 text-left">الحالة / إجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {statementQuery.data.entries.map((entry) => {
                    const isCancelled = Boolean(entry.cancelledAt);
                    return (
                      <tr
                        key={entry.id}
                        className={cn(isCancelled && 'bg-muted/30 text-muted-foreground')}
                      >
                        <td className="px-3 py-2.5 whitespace-nowrap tabular-nums" dir="ltr">
                          {displayDate(entry.date)}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant={STATEMENT_TYPE_META[entry.type].variant} className="text-[10px]">
                              {STATEMENT_TYPE_META[entry.type].label}
                            </Badge>
                            <span className={cn(isCancelled && 'line-through')}>
                              {entry.description}
                            </span>
                          </div>
                          {entry.cancelReason ? (
                            <div className="mt-0.5 text-xs text-destructive">
                              سبب الإلغاء: {entry.cancelReason}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {entry.safeType ? (
                            <span className="inline-flex items-center gap-1 text-xs">
                              {entry.safeType === 'card' ? (
                                <CreditCard className="h-3.5 w-3.5 text-muted-foreground" />
                              ) : (
                                <Wallet className="h-3.5 w-3.5 text-muted-foreground" />
                              )}
                              {SAFE_LABELS[entry.safeType]}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td
                          className="px-3 py-2.5 whitespace-nowrap font-medium tabular-nums"
                          dir="ltr"
                        >
                          {entry.debit > 0 ? formatMoney(entry.debit, currencyLabel) : '—'}
                        </td>
                        <td
                          className="px-3 py-2.5 whitespace-nowrap font-medium tabular-nums"
                          dir="ltr"
                        >
                          {entry.credit > 0 ? formatMoney(entry.credit, currencyLabel) : '—'}
                        </td>
                        <td
                          className="px-3 py-2.5 whitespace-nowrap font-bold text-foreground tabular-nums"
                          dir="ltr"
                        >
                          {formatMoney(entry.runningBalance, currencyLabel)}
                        </td>
                        <td className="px-3 py-2.5 text-left whitespace-nowrap">
                          {isCancelled ? (
                            <Badge variant="destructive">ملغاة</Badge>
                          ) : entry.type === 'payment' && canManageParties ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="no-print text-destructive hover:bg-red-50 hover:text-destructive"
                              onClick={() => {
                                setCancellingEntry(entry);
                                setCancelReason('');
                                setCancelError(null);
                              }}
                            >
                              <Ban className="h-3.5 w-3.5" />
                              إلغاء
                            </Button>
                          ) : (
                            <Badge variant="secondary">مؤكد</Badge>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Modal>

      {/* Cancel Payment Confirmation Modal */}
      <Modal
        open={Boolean(cancellingEntry)}
        onClose={() => {
          if (!cancelPaymentMutation.isPending) {
            setCancellingEntry(null);
          }
        }}
        title="تأكيد إلغاء الدفعة"
        description={
          cancellingEntry
            ? `سيتم إلغاء ${cancellingEntry.description} بقيمة ${formatMoney(cancellingEntry.credit, currencyLabel)} وإعادة احتساب الرصيد.`
            : undefined
        }
        maxWidth="md"
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => setCancellingEntry(null)}
              disabled={cancelPaymentMutation.isPending}
            >
              تراجع
            </Button>
            <Button
              type="submit"
              form="cancel-party-payment-form"
              variant="destructive"
              disabled={cancelPaymentMutation.isPending}
            >
              {cancelPaymentMutation.isPending ? 'جاري الإلغاء...' : 'تأكيد الإلغاء'}
            </Button>
          </>
        }
      >
        <form
          id="cancel-party-payment-form"
          onSubmit={handleConfirmCancelPayment}
          className="space-y-4"
        >
          {cancelError ? <ErrorAlert message={cancelError} /> : null}
          <div className="space-y-1.5">
            <label htmlFor="cancelPaymentReason" className="block text-sm font-medium text-foreground">
              سبب الإلغاء (اختياري)
            </label>
            <input
              id="cancelPaymentReason"
              type="text"
              maxLength={240}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="مثال: إدخال مبلغ بالخطأ"
              className={INPUT_CLASS}
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
