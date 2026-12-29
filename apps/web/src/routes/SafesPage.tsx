import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_TIMEZONE,
  displayDate,
  formatMoney,
  moneyInput,
  type OwnerTransactionType,
  parseMoney,
  type SafeType,
  todayInputInTz,
} from '@shelf-sync/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Ban,
  Banknote,
  Building2,
  CreditCard,
  Landmark,
  LogIn,
  Plus,
  Receipt,
  Settings2,
  Smartphone,
  Wallet,
} from 'lucide-react';
import { type FormEvent, useMemo, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Modal } from '@/components/ui/modal';
import {
  cancelExpense,
  cancelOwnerTransaction,
  cancelSafeTransfer,
  createExpense,
  createIdempotencyKey,
  createOwnerTransaction,
  createSafeTransfer,
  fetchSafesSummary,
  updateSafeOpeningBalances,
} from '@/lib/api';
import { useTenantSession } from '@/lib/tenant-session';
import { cn } from '@/lib/utils';

type SafesTab = 'expenses' | 'transfers' | 'owner';

interface CancelTarget {
  kind: 'expense' | 'transfer' | 'owner';
  id: string;
  label: string;
  amount: number;
}

const SAFE_LABELS: Record<SafeType, string> = {
  cash: 'خزنة الكاش',
  wallet: 'المحافظ الإلكترونية',
  card: 'خزنة البطاقات',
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

function SafeIcon({ safeType, className }: { safeType: SafeType; className?: string }) {
  if (safeType === 'cash') {
    return <Banknote className={className} />;
  }
  if (safeType === 'wallet') {
    return <Smartphone className={className} />;
  }
  return <CreditCard className={className} />;
}

export function SafesPage() {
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

  const [activeTab, setActiveTab] = useState<SafesTab>('expenses');

  // Opening Balances Modal state
  const [openingModalOpen, setOpeningModalOpen] = useState(false);
  const [openingCashText, setOpeningCashText] = useState('0.00');
  const [openingWalletText, setOpeningWalletText] = useState('0.00');
  const [openingCardText, setOpeningCardText] = useState('0.00');
  const [openingCardEnabled, setOpeningCardEnabled] = useState(false);
  const [openingFormError, setOpeningFormError] = useState<string | null>(null);

  // Expense Modal state
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [expenseSafeType, setExpenseSafeType] = useState<SafeType>('cash');
  const [expenseCategory, setExpenseCategory] = useState<string>(DEFAULT_EXPENSE_CATEGORIES[0]);
  const [expenseAmountText, setExpenseAmountText] = useState('');
  const [expenseDate, setExpenseDate] = useState('');
  const [expenseNotes, setExpenseNotes] = useState('');
  const [expenseFormError, setExpenseFormError] = useState<string | null>(null);

  // Transfer Modal state
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [fromSafeType, setFromSafeType] = useState<SafeType>('cash');
  const [toSafeType, setToSafeType] = useState<SafeType>('wallet');
  const [transferAmountText, setTransferAmountText] = useState('');
  const [transferDate, setTransferDate] = useState('');
  const [transferNotes, setTransferNotes] = useState('');
  const [transferFormError, setTransferFormError] = useState<string | null>(null);

  // Owner Transaction Modal state
  const [ownerModalOpen, setOwnerModalOpen] = useState(false);
  const [ownerType, setOwnerType] = useState<OwnerTransactionType>('deposit');
  const [ownerSafeType, setOwnerSafeType] = useState<SafeType>('cash');
  const [ownerAmountText, setOwnerAmountText] = useState('');
  const [ownerDate, setOwnerDate] = useState('');
  const [ownerNotes, setOwnerNotes] = useState('');
  const [ownerFormError, setOwnerFormError] = useState<string | null>(null);
  const expenseIdemKeyRef = useRef<string>(createIdempotencyKey());
  const transferIdemKeyRef = useRef<string>(createIdempotencyKey());
  const ownerIdemKeyRef = useRef<string>(createIdempotencyKey());

  // Cancel Modal state
  const [cancelTarget, setCancelTarget] = useState<CancelTarget | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState<string | null>(null);

  const timezone = tenantContext?.settings.timezone || DEFAULT_TIMEZONE;
  const currencyLabel = tenantContext?.settings.currencyLabel || 'ج.م';
  const canExpenses = can('safes:expenses');
  const canManageSafes = can('safes:manage');
  const sessionReady = Boolean(clerkConfigured && isSignedIn && orgId);

  const summaryQuery = useQuery({
    queryKey: ['safes-summary', orgId],
    queryFn: async () => {
      const token = await getToken();
      if (!token) {
        throw new Error('تعذر الحصول على رمز المصادقة. يرجى تسجيل الدخول مرة أخرى.');
      }
      return fetchSafesSummary(token);
    },
    enabled: sessionReady && Boolean(tenantContext) && canExpenses,
  });

  const cardSafeEnabled = Boolean(
    summaryQuery.data?.cardSafeEnabled ?? tenantContext?.settings.cardSafeEnabled,
  );

  const availableSafes = useMemo<SafeType[]>(
    () => (cardSafeEnabled ? ['cash', 'wallet', 'card'] : ['cash', 'wallet']),
    [cardSafeEnabled],
  );

  async function invalidateSafes() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['safes-summary', orgId] }),
      queryClient.invalidateQueries({ queryKey: ['active-shift', orgId] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary', orgId] }),
      queryClient.invalidateQueries({ queryKey: ['reports-overview', orgId] }),
    ]);
  }

  const updateOpeningMutation = useMutation({
    mutationFn: async (input: {
      openingCashBalance: number;
      openingWalletBalance: number;
      openingCardBalance: number;
      cardSafeEnabled: boolean;
    }) => {
      const token = await getToken();
      if (!token) {
        throw new Error('تعذر الحصول على رمز المصادقة. يرجى تسجيل الدخول مرة أخرى.');
      }
      return updateSafeOpeningBalances(token, input);
    },
    onSuccess: async () => {
      await Promise.all([
        invalidateSafes(),
        queryClient.invalidateQueries({ queryKey: ['tenant-context', orgId] }),
      ]);
      setOpeningModalOpen(false);
      setOpeningFormError(null);
    },
    onError: (err) => {
      setOpeningFormError(err instanceof Error ? err.message : 'تعذر تحديث إعدادات الخزن');
    },
  });

  const createExpenseMutation = useMutation({
    mutationFn: async (payload: {
      safeType: SafeType;
      category: string;
      amount: number;
      date: string;
      notes: string;
      idempotencyKey: string;
    }) => {
      const token = await getToken();
      if (!token) {
        throw new Error('تعذر الحصول على رمز المصادقة. يرجى تسجيل الدخول مرة أخرى.');
      }
      return createExpense(
        token,
        {
          safeType: payload.safeType,
          category: payload.category,
          amount: payload.amount,
          date: payload.date,
          notes: payload.notes,
        },
        payload.idempotencyKey,
      );
    },
    onSuccess: async () => {
      expenseIdemKeyRef.current = createIdempotencyKey();
      await invalidateSafes();
      setExpenseModalOpen(false);
      setExpenseFormError(null);
    },
    onError: (err) => {
      setExpenseFormError(err instanceof Error ? err.message : 'تعذر تسجيل المصروف');
    },
  });

  const createTransferMutation = useMutation({
    mutationFn: async (payload: {
      fromSafeType: SafeType;
      toSafeType: SafeType;
      amount: number;
      date: string;
      notes: string;
      idempotencyKey: string;
    }) => {
      const token = await getToken();
      if (!token) {
        throw new Error('تعذر الحصول على رمز المصادقة. يرجى تسجيل الدخول مرة أخرى.');
      }
      return createSafeTransfer(
        token,
        {
          fromSafeType: payload.fromSafeType,
          toSafeType: payload.toSafeType,
          amount: payload.amount,
          date: payload.date,
          notes: payload.notes,
        },
        payload.idempotencyKey,
      );
    },
    onSuccess: async () => {
      transferIdemKeyRef.current = createIdempotencyKey();
      await invalidateSafes();
      setTransferModalOpen(false);
      setTransferFormError(null);
    },
    onError: (err) => {
      setTransferFormError(err instanceof Error ? err.message : 'تعذر تنفيذ التحويل');
    },
  });

  const createOwnerTxMutation = useMutation({
    mutationFn: async (payload: {
      type: OwnerTransactionType;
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
      return createOwnerTransaction(
        token,
        {
          type: payload.type,
          safeType: payload.safeType,
          amount: payload.amount,
          date: payload.date,
          notes: payload.notes,
        },
        payload.idempotencyKey,
      );
    },
    onSuccess: async () => {
      ownerIdemKeyRef.current = createIdempotencyKey();
      await invalidateSafes();
      setOwnerModalOpen(false);
      setOwnerFormError(null);
    },
    onError: (err) => {
      setOwnerFormError(err instanceof Error ? err.message : 'تعذر تسجيل حركة المالك');
    },
  });

  const cancelRecordMutation = useMutation({
    mutationFn: async (payload: { target: CancelTarget; reason: string }) => {
      const token = await getToken();
      if (!token) {
        throw new Error('تعذر الحصول على رمز المصادقة. يرجى تسجيل الدخول مرة أخرى.');
      }
      if (payload.target.kind === 'expense') {
        return cancelExpense(token, payload.target.id, { reason: payload.reason });
      }
      if (payload.target.kind === 'transfer') {
        return cancelSafeTransfer(token, payload.target.id, { reason: payload.reason });
      }
      return cancelOwnerTransaction(token, payload.target.id, { reason: payload.reason });
    },
    onSuccess: async () => {
      await invalidateSafes();
      setCancelTarget(null);
      setCancelReason('');
      setCancelError(null);
    },
    onError: (err) => {
      setCancelError(err instanceof Error ? err.message : 'تعذر إلغاء العملية');
    },
  });

  function openOpeningModal() {
    const opening = summaryQuery.data?.openingBalances ?? {
      cash: tenantContext?.settings.openingCashBalance ?? 0,
      wallet: tenantContext?.settings.openingWalletBalance ?? 0,
      card: tenantContext?.settings.openingCardBalance ?? 0,
    };
    setOpeningCashText(moneyInput(opening.cash));
    setOpeningWalletText(moneyInput(opening.wallet));
    setOpeningCardText(moneyInput(opening.card));
    setOpeningCardEnabled(cardSafeEnabled);
    setOpeningFormError(null);
    setOpeningModalOpen(true);
  }

  function openExpenseModal() {
    expenseIdemKeyRef.current = createIdempotencyKey();
    setExpenseSafeType('cash');
    setExpenseCategory(DEFAULT_EXPENSE_CATEGORIES[0]);
    setExpenseAmountText('');
    setExpenseDate(todayInputInTz(timezone));
    setExpenseNotes('');
    setExpenseFormError(null);
    setExpenseModalOpen(true);
  }

  function openTransferModal() {
    transferIdemKeyRef.current = createIdempotencyKey();
    setFromSafeType('cash');
    setToSafeType('wallet');
    setTransferAmountText('');
    setTransferDate(todayInputInTz(timezone));
    setTransferNotes('');
    setTransferFormError(null);
    setTransferModalOpen(true);
  }

  function openOwnerModal() {
    ownerIdemKeyRef.current = createIdempotencyKey();
    setOwnerType('deposit');
    setOwnerSafeType('cash');
    setOwnerAmountText('');
    setOwnerDate(todayInputInTz(timezone));
    setOwnerNotes('');
    setOwnerFormError(null);
    setOwnerModalOpen(true);
  }

  function handleOpeningSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (updateOpeningMutation.isPending) {
      return;
    }
    setOpeningFormError(null);

    const cash = parseMoney(openingCashText.trim() || '0');
    const wallet = parseMoney(openingWalletText.trim() || '0');
    const card = parseMoney(openingCardText.trim() || '0');

    if (cash === null || cash < 0 || wallet === null || wallet < 0 || card === null || card < 0) {
      setOpeningFormError('يرجى إدخال أرصدة افتتاحية صحيحة وغير سالبة.');
      return;
    }

    updateOpeningMutation.mutate({
      openingCashBalance: cash,
      openingWalletBalance: wallet,
      openingCardBalance: card,
      cardSafeEnabled: openingCardEnabled,
    });
  }

  function handleExpenseSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (createExpenseMutation.isPending) {
      return;
    }
    setExpenseFormError(null);

    const trimmedCategory = expenseCategory.trim();
    if (!trimmedCategory) {
      setExpenseFormError('بند المصروف مطلوب.');
      return;
    }
    const parsedAmount = parseMoney(expenseAmountText);
    if (parsedAmount === null || parsedAmount <= 0) {
      setExpenseFormError('يرجى إدخال مبلغ صحيح أكبر من صفر.');
      return;
    }
    if (!expenseDate) {
      setExpenseFormError('يرجى تحديد تاريخ المصروف.');
      return;
    }
    if (!availableSafes.includes(expenseSafeType)) {
      setExpenseFormError('الخزنة المختارة غير مفعلة حالياً.');
      return;
    }

    createExpenseMutation.mutate({
      safeType: expenseSafeType,
      category: trimmedCategory,
      amount: parsedAmount,
      date: expenseDate,
      notes: expenseNotes.trim(),
      idempotencyKey: expenseIdemKeyRef.current,
    });
  }

  function handleTransferSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (createTransferMutation.isPending) {
      return;
    }
    setTransferFormError(null);

    if (fromSafeType === toSafeType) {
      setTransferFormError('يجب أن تختلف الخزنة المحوّل إليها عن الخزنة المحوّل منها.');
      return;
    }
    if (!availableSafes.includes(fromSafeType) || !availableSafes.includes(toSafeType)) {
      setTransferFormError('إحدى الخزن المختارة غير مفعلة حالياً.');
      return;
    }
    const parsedAmount = parseMoney(transferAmountText);
    if (parsedAmount === null || parsedAmount <= 0) {
      setTransferFormError('يرجى إدخال مبلغ تحويل صحيح أكبر من صفر.');
      return;
    }
    if (!transferDate) {
      setTransferFormError('يرجى تحديد تاريخ التحويل.');
      return;
    }

    createTransferMutation.mutate({
      fromSafeType,
      toSafeType,
      amount: parsedAmount,
      date: transferDate,
      notes: transferNotes.trim(),
      idempotencyKey: transferIdemKeyRef.current,
    });
  }

  function handleOwnerSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (createOwnerTxMutation.isPending) {
      return;
    }
    setOwnerFormError(null);

    if (!availableSafes.includes(ownerSafeType)) {
      setOwnerFormError('الخزنة المختارة غير مفعلة حالياً.');
      return;
    }
    const parsedAmount = parseMoney(ownerAmountText);
    if (parsedAmount === null || parsedAmount <= 0) {
      setOwnerFormError('يرجى إدخال مبلغ صحيح أكبر من صفر.');
      return;
    }
    if (!ownerDate) {
      setOwnerFormError('يرجى تحديد التاريخ.');
      return;
    }

    createOwnerTxMutation.mutate({
      type: ownerType,
      safeType: ownerSafeType,
      amount: parsedAmount,
      date: ownerDate,
      notes: ownerNotes.trim(),
      idempotencyKey: ownerIdemKeyRef.current,
    });
  }

  function handleConfirmCancel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!cancelTarget || cancelRecordMutation.isPending) {
      return;
    }
    setCancelError(null);
    cancelRecordMutation.mutate({
      target: cancelTarget,
      reason: cancelReason.trim(),
    });
  }

  if (!clerkConfigured) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Wallet className="h-5 w-5 text-primary" />
            الخزن والمصاريف
          </CardTitle>
          <CardDescription>
            خدمة المصادقة غير مهيأة في هذه البيئة لعرض أرصدة الخزن.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            أضف مفتاح <code dir="ltr">VITE_CLERK_PUBLISHABLE_KEY</code> ثم سجّل الدخول للوصول إلى
            خزن المتجر.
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
            سجّل الدخول بحسابك للوصول إلى الخزن والمصاريف وحركات السيولة.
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
            يرجى اختيار مؤسسة/متجر من مبدّل المتاجر في الشريط العلوي لعرض الخزن والمصاريف.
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

  if (tenantContext && !canExpenses) {
    return (
      <Card className="border-amber-200 bg-amber-50/40">
        <CardHeader>
          <CardTitle className="text-amber-900">صلاحية غير كافية</CardTitle>
          <CardDescription className="text-amber-800">
            ليس لديك صلاحية الوصول إلى شاشة الخزن والمصاريف (`safes:expenses`). تواصل مع مالك المتجر
            لتحديث صلاحياتك.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const summary = summaryQuery.data;
  const showOwnerTab = Boolean(canManageSafes && summary && summary.ownerTransactions !== null);
  const effectiveTab: SafesTab =
    activeTab === 'owner' && !showOwnerTab ? 'expenses' : activeTab;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <section className="rounded-xl border border-border bg-card p-5 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                <Landmark className="h-5 w-5" />
              </span>
              <h2 className="text-xl font-bold text-foreground sm:text-2xl">الخزن والمصاريف</h2>
            </div>
            <p className="text-sm text-muted-foreground">
              أرصدة الخزن المشتقة من العمليات المؤكدة، المصاريف التشغيلية، والتحويلات الداخلية.
            </p>
          </div>

          {canManageSafes ? (
            <Button
              variant="outline"
              onClick={openOpeningModal}
              disabled={summaryQuery.isLoading}
            >
              <Settings2 className="h-4 w-4" />
              إعداد الخزن والأرصدة الافتتاحية
            </Button>
          ) : null}
        </div>
      </section>

      {summaryQuery.isLoading ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            جاري تحميل أرصدة الخزن والحركات المالية...
          </CardContent>
        </Card>
      ) : summaryQuery.isError ? (
        <Card>
          <CardContent className="p-5 space-y-3">
            <ErrorAlert
              message={
                summaryQuery.error instanceof Error
                  ? summaryQuery.error.message
                  : 'تعذر تحميل ملخص الخزن'
              }
            />
            <Button variant="outline" size="sm" onClick={() => summaryQuery.refetch()}>
              إعادة المحاولة
            </Button>
          </CardContent>
        </Card>
      ) : summary ? (
        <>
          {/* Top Treasury Cards */}
          <section
            className={cn(
              'grid gap-4 sm:grid-cols-2',
              summary.cardSafeEnabled ? 'lg:grid-cols-4' : 'lg:grid-cols-3',
            )}
          >
            <Card className="border-border bg-card">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardDescription className="font-medium text-foreground">خزنة الكاش</CardDescription>
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-secondary text-secondary-foreground">
                    <Banknote className="h-4 w-4" />
                  </span>
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold text-foreground tabular-nums" dir="ltr">
                  {formatMoney(summary.balances.cash, currencyLabel)}
                </p>
                {summary.openingBalances ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    افتتاحي:{' '}
                    <span dir="ltr" className="tabular-nums">
                      {formatMoney(summary.openingBalances.cash, currencyLabel)}
                    </span>
                  </p>
                ) : null}
              </CardContent>
            </Card>

            <Card className="border-border bg-card">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardDescription className="font-medium text-foreground">
                    المحافظ الإلكترونية
                  </CardDescription>
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-secondary text-secondary-foreground">
                    <Smartphone className="h-4 w-4" />
                  </span>
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold text-foreground tabular-nums" dir="ltr">
                  {formatMoney(summary.balances.wallet, currencyLabel)}
                </p>
                {summary.openingBalances ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    افتتاحي:{' '}
                    <span dir="ltr" className="tabular-nums">
                      {formatMoney(summary.openingBalances.wallet, currencyLabel)}
                    </span>
                  </p>
                ) : null}
              </CardContent>
            </Card>

            {summary.cardSafeEnabled ? (
              <Card className="border-border bg-card">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardDescription className="font-medium text-foreground">
                      خزنة البطاقات
                    </CardDescription>
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-secondary text-secondary-foreground">
                      <CreditCard className="h-4 w-4" />
                    </span>
                  </div>
                </CardHeader>
                <CardContent>
                  <p className="text-2xl font-bold text-foreground tabular-nums" dir="ltr">
                    {formatMoney(summary.balances.card, currencyLabel)}
                  </p>
                  {summary.openingBalances ? (
                    <p className="mt-1 text-xs text-muted-foreground">
                      افتتاحي:{' '}
                      <span dir="ltr" className="tabular-nums">
                        {formatMoney(summary.openingBalances.card, currencyLabel)}
                      </span>
                    </p>
                  ) : null}
                </CardContent>
              </Card>
            ) : null}

            <Card className="border-primary/30 bg-accent/40">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardDescription className="font-bold text-accent-foreground">
                    إجمالي السيولة
                  </CardDescription>
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                    <Wallet className="h-4 w-4" />
                  </span>
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold text-primary tabular-nums" dir="ltr">
                  {formatMoney(summary.balances.total, currencyLabel)}
                </p>
                <p className="mt-1 text-xs text-accent-foreground/80">
                  إجمالي الرصيد المتاح عبر الخزن المفعّلة
                </p>
              </CardContent>
            </Card>
          </section>

          {/* Tabs + Actions */}
          <Card className="overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-border bg-muted/30 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={effectiveTab === 'expenses'}
                  onClick={() => setActiveTab('expenses')}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors',
                    effectiveTab === 'expenses'
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'bg-card text-muted-foreground border border-border hover:text-foreground',
                  )}
                >
                  <Receipt className="h-4 w-4" />
                  المصاريف التشغيلية
                  <Badge
                    variant={effectiveTab === 'expenses' ? 'secondary' : 'outline'}
                    className="tabular-nums px-1.5 py-0 text-[11px]"
                  >
                    {summary.expenses.length}
                  </Badge>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={effectiveTab === 'transfers'}
                  onClick={() => setActiveTab('transfers')}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors',
                    effectiveTab === 'transfers'
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'bg-card text-muted-foreground border border-border hover:text-foreground',
                  )}
                >
                  <ArrowLeftRight className="h-4 w-4" />
                  التحويل بين الخزن
                  <Badge
                    variant={effectiveTab === 'transfers' ? 'secondary' : 'outline'}
                    className="tabular-nums px-1.5 py-0 text-[11px]"
                  >
                    {summary.transfers.length}
                  </Badge>
                </button>

                {showOwnerTab ? (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveTab === 'owner'}
                    onClick={() => setActiveTab('owner')}
                    className={cn(
                      'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors',
                      effectiveTab === 'owner'
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : 'bg-card text-muted-foreground border border-border hover:text-foreground',
                    )}
                  >
                    <Landmark className="h-4 w-4" />
                    حركات المالك
                    <Badge
                      variant={effectiveTab === 'owner' ? 'secondary' : 'outline'}
                      className="tabular-nums px-1.5 py-0 text-[11px]"
                    >
                      {summary.ownerTransactions?.length ?? 0}
                    </Badge>
                  </button>
                ) : null}
              </div>

              <div>
                {effectiveTab === 'expenses' ? (
                  <Button size="sm" onClick={openExpenseModal}>
                    <Plus className="h-4 w-4" />+ تسجيل مصروف
                  </Button>
                ) : null}

                {effectiveTab === 'transfers' && canManageSafes ? (
                  <Button size="sm" onClick={openTransferModal}>
                    <Plus className="h-4 w-4" />+ تحويل بين الخزن
                  </Button>
                ) : null}

                {effectiveTab === 'owner' && showOwnerTab ? (
                  <Button size="sm" onClick={openOwnerModal}>
                    <Plus className="h-4 w-4" />+ إيداع / سحب المالك
                  </Button>
                ) : null}
              </div>
            </div>

            {/* Tab 1: Expenses */}
            {effectiveTab === 'expenses' ? (
              summary.expenses.length === 0 ? (
                <CardContent className="py-12 text-center space-y-2">
                  <p className="text-base font-bold text-foreground">لا توجد مصاريف مسجلة</p>
                  <p className="text-sm text-muted-foreground">
                    سجّل المصاريف التشغيلية لمتابعة صافي الربح وأرصدة الخزن بدقة.
                  </p>
                </CardContent>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-sm">
                    <thead className="border-b border-border bg-muted/40 text-xs font-bold text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3">التاريخ</th>
                        <th className="px-4 py-3">البند</th>
                        <th className="px-4 py-3">الخزنة</th>
                        <th className="px-4 py-3">المبلغ</th>
                        <th className="px-4 py-3">الملاحظات</th>
                        <th className="px-4 py-3 text-left">الحالة / إجراء</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {summary.expenses.map((expense) => {
                        const isCancelled = Boolean(expense.cancelledAt);
                        return (
                          <tr
                            key={expense.id}
                            className={cn(
                              'transition-colors hover:bg-muted/25',
                              isCancelled && 'bg-muted/30 text-muted-foreground',
                            )}
                          >
                            <td className="px-4 py-3 whitespace-nowrap tabular-nums" dir="ltr">
                              {displayDate(expense.date)}
                            </td>
                            <td className="px-4 py-3 font-bold">
                              <span className={cn(isCancelled && 'line-through')}>
                                {expense.category}
                              </span>
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                                <SafeIcon
                                  safeType={expense.safeType}
                                  className="h-3.5 w-3.5 text-muted-foreground"
                                />
                                {SAFE_LABELS[expense.safeType]}
                              </span>
                            </td>
                            <td
                              className="px-4 py-3 whitespace-nowrap font-bold tabular-nums"
                              dir="ltr"
                            >
                              {formatMoney(expense.amount, currencyLabel)}
                            </td>
                            <td className="px-4 py-3 text-muted-foreground">
                              <div>{expense.notes || '—'}</div>
                              {expense.cancelReason ? (
                                <div className="mt-0.5 text-xs text-destructive">
                                  سبب الإلغاء: {expense.cancelReason}
                                </div>
                              ) : null}
                            </td>
                            <td className="px-4 py-3 text-left whitespace-nowrap">
                              {isCancelled ? (
                                <Badge variant="destructive">ملغاة</Badge>
                              ) : (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="text-destructive hover:bg-red-50 hover:text-destructive"
                                  onClick={() => {
                                    setCancelTarget({
                                      kind: 'expense',
                                      id: expense.id,
                                      label: `مصروف (${expense.category})`,
                                      amount: expense.amount,
                                    });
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
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )
            ) : null}

            {/* Tab 2: Transfers */}
            {effectiveTab === 'transfers' ? (
              summary.transfers.length === 0 ? (
                <CardContent className="py-12 text-center space-y-2">
                  <p className="text-base font-bold text-foreground">لا توجد تحويلات بين الخزن</p>
                  <p className="text-sm text-muted-foreground">
                    يمكن للمالك تسجيل تحويلات داخلية بين الكاش والمحافظ الإلكترونية والبطاقات.
                  </p>
                </CardContent>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-sm">
                    <thead className="border-b border-border bg-muted/40 text-xs font-bold text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3">التاريخ</th>
                        <th className="px-4 py-3">من خزنة</th>
                        <th className="px-4 py-3">إلى خزنة</th>
                        <th className="px-4 py-3">المبلغ</th>
                        <th className="px-4 py-3">الملاحظات</th>
                        <th className="px-4 py-3 text-left">الحالة / إجراء</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {summary.transfers.map((transfer) => {
                        const isCancelled = Boolean(transfer.cancelledAt);
                        return (
                          <tr
                            key={transfer.id}
                            className={cn(
                              'transition-colors hover:bg-muted/25',
                              isCancelled && 'bg-muted/30 text-muted-foreground',
                            )}
                          >
                            <td className="px-4 py-3 whitespace-nowrap tabular-nums" dir="ltr">
                              {displayDate(transfer.date)}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                                <SafeIcon
                                  safeType={transfer.fromSafeType}
                                  className="h-3.5 w-3.5 text-muted-foreground"
                                />
                                {SAFE_LABELS[transfer.fromSafeType]}
                              </span>
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                                <SafeIcon
                                  safeType={transfer.toSafeType}
                                  className="h-3.5 w-3.5 text-muted-foreground"
                                />
                                {SAFE_LABELS[transfer.toSafeType]}
                              </span>
                            </td>
                            <td
                              className={cn(
                                'px-4 py-3 whitespace-nowrap font-bold tabular-nums',
                                isCancelled && 'line-through',
                              )}
                              dir="ltr"
                            >
                              {formatMoney(transfer.amount, currencyLabel)}
                            </td>
                            <td className="px-4 py-3 text-muted-foreground">
                              <div>{transfer.notes || '—'}</div>
                              {transfer.cancelReason ? (
                                <div className="mt-0.5 text-xs text-destructive">
                                  سبب الإلغاء: {transfer.cancelReason}
                                </div>
                              ) : null}
                            </td>
                            <td className="px-4 py-3 text-left whitespace-nowrap">
                              {isCancelled ? (
                                <Badge variant="destructive">ملغاة</Badge>
                              ) : canManageSafes ? (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="text-destructive hover:bg-red-50 hover:text-destructive"
                                  onClick={() => {
                                    setCancelTarget({
                                      kind: 'transfer',
                                      id: transfer.id,
                                      label: `تحويل من ${SAFE_LABELS[transfer.fromSafeType]} إلى ${SAFE_LABELS[transfer.toSafeType]}`,
                                      amount: transfer.amount,
                                    });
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
              )
            ) : null}

            {/* Tab 3: Owner Transactions */}
            {effectiveTab === 'owner' && showOwnerTab ? (
              (summary.ownerTransactions?.length ?? 0) === 0 ? (
                <CardContent className="py-12 text-center space-y-2">
                  <p className="text-base font-bold text-foreground">لا توجد حركات للمالك</p>
                  <p className="text-sm text-muted-foreground">
                    سجّل إيداعات رأس المال أو مسحوبات المالك من الخزن دون التأثير على الأرباح.
                  </p>
                </CardContent>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-sm">
                    <thead className="border-b border-border bg-muted/40 text-xs font-bold text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3">التاريخ</th>
                        <th className="px-4 py-3">نوع الحركة</th>
                        <th className="px-4 py-3">الخزنة</th>
                        <th className="px-4 py-3">المبلغ</th>
                        <th className="px-4 py-3">الملاحظات</th>
                        <th className="px-4 py-3 text-left">الحالة / إجراء</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {summary.ownerTransactions?.map((tx) => {
                        const isCancelled = Boolean(tx.cancelledAt);
                        const isDeposit = tx.type === 'deposit';
                        return (
                          <tr
                            key={tx.id}
                            className={cn(
                              'transition-colors hover:bg-muted/25',
                              isCancelled && 'bg-muted/30 text-muted-foreground',
                            )}
                          >
                            <td className="px-4 py-3 whitespace-nowrap tabular-nums" dir="ltr">
                              {displayDate(tx.date)}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <Badge variant={isDeposit ? 'success' : 'warning'}>
                                {isDeposit ? (
                                  <ArrowDownLeft className="h-3.5 w-3.5" />
                                ) : (
                                  <ArrowUpRight className="h-3.5 w-3.5" />
                                )}
                                {isDeposit ? 'إيداع المالك' : 'سحب المالك'}
                              </Badge>
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                                <SafeIcon
                                  safeType={tx.safeType}
                                  className="h-3.5 w-3.5 text-muted-foreground"
                                />
                                {SAFE_LABELS[tx.safeType]}
                              </span>
                            </td>
                            <td
                              className={cn(
                                'px-4 py-3 whitespace-nowrap font-bold tabular-nums',
                                isCancelled && 'line-through',
                              )}
                              dir="ltr"
                            >
                              {formatMoney(tx.amount, currencyLabel)}
                            </td>
                            <td className="px-4 py-3 text-muted-foreground">
                              <div>{tx.notes || '—'}</div>
                              {tx.cancelReason ? (
                                <div className="mt-0.5 text-xs text-destructive">
                                  سبب الإلغاء: {tx.cancelReason}
                                </div>
                              ) : null}
                            </td>
                            <td className="px-4 py-3 text-left whitespace-nowrap">
                              {isCancelled ? (
                                <Badge variant="destructive">ملغاة</Badge>
                              ) : (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="text-destructive hover:bg-red-50 hover:text-destructive"
                                  onClick={() => {
                                    setCancelTarget({
                                      kind: 'owner',
                                      id: tx.id,
                                      label: isDeposit ? 'إيداع المالك' : 'سحب المالك',
                                      amount: tx.amount,
                                    });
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
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )
            ) : null}
          </Card>
        </>
      ) : null}

      {/* Opening Balances & Card Safe Settings Modal */}
      <Modal
        open={openingModalOpen}
        onClose={() => {
          if (!updateOpeningMutation.isPending) {
            setOpeningModalOpen(false);
          }
        }}
        title="إعداد الخزن والأرصدة الافتتاحية"
        description="تعديل الأرصدة الافتتاحية للخزن وتفعيل أو تعطيل خزنة البطاقات البنكية."
        maxWidth="lg"
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => setOpeningModalOpen(false)}
              disabled={updateOpeningMutation.isPending}
            >
              إلغاء
            </Button>
            <Button
              type="submit"
              form="opening-balances-form"
              disabled={updateOpeningMutation.isPending}
            >
              {updateOpeningMutation.isPending ? 'جاري الحفظ...' : 'حفظ الإعدادات'}
            </Button>
          </>
        }
      >
        <form id="opening-balances-form" onSubmit={handleOpeningSubmit} className="space-y-4">
          {openingFormError ? <ErrorAlert message={openingFormError} /> : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="openingCash" className="block text-sm font-medium text-foreground">
                الرصيد الافتتاحي - خزنة الكاش ({currencyLabel})
              </label>
              <input
                id="openingCash"
                type="text"
                inputMode="decimal"
                dir="ltr"
                value={openingCashText}
                onChange={(e) => setOpeningCashText(e.target.value)}
                placeholder="0.00"
                className={cn(INPUT_CLASS, 'text-right tabular-nums')}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="openingWallet" className="block text-sm font-medium text-foreground">
                الرصيد الافتتاحي - المحافظ الإلكترونية ({currencyLabel})
              </label>
              <input
                id="openingWallet"
                type="text"
                inputMode="decimal"
                dir="ltr"
                value={openingWalletText}
                onChange={(e) => setOpeningWalletText(e.target.value)}
                placeholder="0.00"
                className={cn(INPUT_CLASS, 'text-right tabular-nums')}
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded-lg border border-border bg-muted/30 px-3.5 py-3">
            <div>
              <span className="block text-sm font-bold text-foreground">
                تفعيل خزنة البطاقات (POS / Visa)
              </span>
              <span className="block text-xs text-muted-foreground">
                إتاحة التحصيل والدفع عبر خزنة البطاقات وإظهارها في ملخص السيولة.
              </span>
            </div>
            <input
              type="checkbox"
              checked={openingCardEnabled}
              onChange={(e) => setOpeningCardEnabled(e.target.checked)}
              className="h-4 w-4 accent-primary cursor-pointer"
            />
          </label>

          <div className="space-y-1.5">
            <label htmlFor="openingCard" className="block text-sm font-medium text-foreground">
              الرصيد الافتتاحي - خزنة البطاقات ({currencyLabel})
            </label>
            <input
              id="openingCard"
              type="text"
              inputMode="decimal"
              dir="ltr"
              value={openingCardText}
              onChange={(e) => setOpeningCardText(e.target.value)}
              placeholder="0.00"
              className={cn(INPUT_CLASS, 'text-right tabular-nums')}
            />
          </div>
        </form>
      </Modal>

      {/* Record Expense Modal */}
      <Modal
        open={expenseModalOpen}
        onClose={() => {
          if (!createExpenseMutation.isPending) {
            setExpenseModalOpen(false);
          }
        }}
        title="تسجيل مصروف تشغيلي"
        description="يتم خصم المصروف مباشرة من رصيد الخزنة المحددة بعد التحقق من كفاية الرصيد."
        maxWidth="lg"
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => setExpenseModalOpen(false)}
              disabled={createExpenseMutation.isPending}
            >
              إلغاء
            </Button>
            <Button
              type="submit"
              form="expense-form"
              disabled={createExpenseMutation.isPending}
            >
              {createExpenseMutation.isPending ? 'جاري التسجيل...' : 'تسجيل المصروف'}
            </Button>
          </>
        }
      >
        <form id="expense-form" onSubmit={handleExpenseSubmit} className="space-y-4">
          {expenseFormError ? <ErrorAlert message={expenseFormError} /> : null}

          <div className="space-y-2">
            <span className="block text-sm font-medium text-foreground">
              بند المصروف <span className="text-destructive">*</span>
            </span>
            <div className="flex flex-wrap gap-1.5">
              {DEFAULT_EXPENSE_CATEGORIES.map((category) => {
                const selected = expenseCategory.trim() === category;
                return (
                  <button
                    key={category}
                    type="button"
                    onClick={() => setExpenseCategory(category)}
                    className={cn(
                      'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                      selected
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-secondary/60 text-secondary-foreground hover:bg-secondary',
                    )}
                  >
                    {category}
                  </button>
                );
              })}
            </div>
            <input
              id="expenseCategory"
              type="text"
              required
              maxLength={80}
              value={expenseCategory}
              onChange={(e) => setExpenseCategory(e.target.value)}
              placeholder="اختر بنداً من الأعلى أو اكتب بنداً مخصصاً"
              aria-label="بند المصروف"
              className={INPUT_CLASS}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label htmlFor="expenseSafe" className="block text-sm font-medium text-foreground">
                الخزنة
              </label>
              <select
                id="expenseSafe"
                value={expenseSafeType}
                onChange={(e) => setExpenseSafeType(e.target.value as SafeType)}
                className={INPUT_CLASS}
              >
                {availableSafes.map((safe) => (
                  <option key={safe} value={safe}>
                    {SAFE_LABELS[safe]}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="expenseAmount" className="block text-sm font-medium text-foreground">
                المبلغ ({currencyLabel}) <span className="text-destructive">*</span>
              </label>
              <input
                id="expenseAmount"
                type="text"
                inputMode="decimal"
                required
                dir="ltr"
                value={expenseAmountText}
                onChange={(e) => setExpenseAmountText(e.target.value)}
                placeholder="0.00"
                className={cn(INPUT_CLASS, 'text-right tabular-nums')}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="expenseDate" className="block text-sm font-medium text-foreground">
                التاريخ <span className="text-destructive">*</span>
              </label>
              <input
                id="expenseDate"
                type="date"
                required
                dir="ltr"
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className={cn(INPUT_CLASS, 'text-right tabular-nums')}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="expenseNotes" className="block text-sm font-medium text-foreground">
              ملاحظات
            </label>
            <input
              id="expenseNotes"
              type="text"
              maxLength={400}
              value={expenseNotes}
              onChange={(e) => setExpenseNotes(e.target.value)}
              placeholder="تفاصيل الفاتورة أو المستفيد..."
              className={INPUT_CLASS}
            />
          </div>
        </form>
      </Modal>

      {/* Safe Transfer Modal */}
      <Modal
        open={transferModalOpen}
        onClose={() => {
          if (!createTransferMutation.isPending) {
            setTransferModalOpen(false);
          }
        }}
        title="تحويل بين الخزن"
        description="نقل سيولة من خزنة إلى أخرى مع التحقق من عدم انكشاف الخزنة المحوّل منها."
        maxWidth="md"
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => setTransferModalOpen(false)}
              disabled={createTransferMutation.isPending}
            >
              إلغاء
            </Button>
            <Button
              type="submit"
              form="transfer-form"
              disabled={createTransferMutation.isPending}
            >
              {createTransferMutation.isPending ? 'جاري التحويل...' : 'تنفيذ التحويل'}
            </Button>
          </>
        }
      >
        <form id="transfer-form" onSubmit={handleTransferSubmit} className="space-y-4">
          {transferFormError ? <ErrorAlert message={transferFormError} /> : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="fromSafe" className="block text-sm font-medium text-foreground">
                من خزنة
              </label>
              <select
                id="fromSafe"
                value={fromSafeType}
                onChange={(e) => {
                  const nextFrom = e.target.value as SafeType;
                  setFromSafeType(nextFrom);
                  if (nextFrom === toSafeType) {
                    const alternative = availableSafes.find((safe) => safe !== nextFrom);
                    if (alternative) {
                      setToSafeType(alternative);
                    }
                  }
                }}
                className={INPUT_CLASS}
              >
                {availableSafes.map((safe) => (
                  <option key={safe} value={safe}>
                    {SAFE_LABELS[safe]}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="toSafe" className="block text-sm font-medium text-foreground">
                إلى خزنة
              </label>
              <select
                id="toSafe"
                value={toSafeType}
                onChange={(e) => setToSafeType(e.target.value as SafeType)}
                className={INPUT_CLASS}
              >
                {availableSafes.map((safe) => (
                  <option key={safe} value={safe}>
                    {SAFE_LABELS[safe]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="transferAmount" className="block text-sm font-medium text-foreground">
                المبلغ ({currencyLabel}) <span className="text-destructive">*</span>
              </label>
              <input
                id="transferAmount"
                type="text"
                inputMode="decimal"
                required
                dir="ltr"
                value={transferAmountText}
                onChange={(e) => setTransferAmountText(e.target.value)}
                placeholder="0.00"
                className={cn(INPUT_CLASS, 'text-right tabular-nums')}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="transferDate" className="block text-sm font-medium text-foreground">
                التاريخ <span className="text-destructive">*</span>
              </label>
              <input
                id="transferDate"
                type="date"
                required
                dir="ltr"
                value={transferDate}
                onChange={(e) => setTransferDate(e.target.value)}
                className={cn(INPUT_CLASS, 'text-right tabular-nums')}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="transferNotes" className="block text-sm font-medium text-foreground">
              ملاحظات
            </label>
            <input
              id="transferNotes"
              type="text"
              maxLength={400}
              value={transferNotes}
              onChange={(e) => setTransferNotes(e.target.value)}
              placeholder="سبب التحويل أو رقم العملية..."
              className={INPUT_CLASS}
            />
          </div>
        </form>
      </Modal>

      {/* Owner Deposit / Withdrawal Modal */}
      <Modal
        open={ownerModalOpen}
        onClose={() => {
          if (!createOwnerTxMutation.isPending) {
            setOwnerModalOpen(false);
          }
        }}
        title="إيداع / سحب المالك"
        description="تسجيل حركة رأس مال (إيداع في الخزنة أو سحب منها) بصلاحية مالك المتجر."
        maxWidth="md"
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => setOwnerModalOpen(false)}
              disabled={createOwnerTxMutation.isPending}
            >
              إلغاء
            </Button>
            <Button
              type="submit"
              form="owner-tx-form"
              disabled={createOwnerTxMutation.isPending}
            >
              {createOwnerTxMutation.isPending ? 'جاري التسجيل...' : 'تسجيل الحركة'}
            </Button>
          </>
        }
      >
        <form id="owner-tx-form" onSubmit={handleOwnerSubmit} className="space-y-4">
          {ownerFormError ? <ErrorAlert message={ownerFormError} /> : null}

          <div className="space-y-1.5">
            <span className="block text-sm font-medium text-foreground">نوع الحركة</span>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setOwnerType('deposit')}
                aria-pressed={ownerType === 'deposit'}
                className={cn(
                  'flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-bold transition-colors',
                  ownerType === 'deposit'
                    ? 'border-primary bg-primary/10 text-primary ring-1 ring-primary'
                    : 'border-border bg-card text-muted-foreground hover:bg-muted/30',
                )}
              >
                <ArrowDownLeft className="h-4 w-4" />
                إيداع المالك
              </button>

              <button
                type="button"
                onClick={() => setOwnerType('withdrawal')}
                aria-pressed={ownerType === 'withdrawal'}
                className={cn(
                  'flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-bold transition-colors',
                  ownerType === 'withdrawal'
                    ? 'border-primary bg-primary/10 text-primary ring-1 ring-primary'
                    : 'border-border bg-card text-muted-foreground hover:bg-muted/30',
                )}
              >
                <ArrowUpRight className="h-4 w-4" />
                سحب المالك
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ownerSafe" className="block text-sm font-medium text-foreground">
              الخزنة
            </label>
            <select
              id="ownerSafe"
              value={ownerSafeType}
              onChange={(e) => setOwnerSafeType(e.target.value as SafeType)}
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
              <label htmlFor="ownerAmount" className="block text-sm font-medium text-foreground">
                المبلغ ({currencyLabel}) <span className="text-destructive">*</span>
              </label>
              <input
                id="ownerAmount"
                type="text"
                inputMode="decimal"
                required
                dir="ltr"
                value={ownerAmountText}
                onChange={(e) => setOwnerAmountText(e.target.value)}
                placeholder="0.00"
                className={cn(INPUT_CLASS, 'text-right tabular-nums')}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="ownerDate" className="block text-sm font-medium text-foreground">
                التاريخ <span className="text-destructive">*</span>
              </label>
              <input
                id="ownerDate"
                type="date"
                required
                dir="ltr"
                value={ownerDate}
                onChange={(e) => setOwnerDate(e.target.value)}
                className={cn(INPUT_CLASS, 'text-right tabular-nums')}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="ownerNotes" className="block text-sm font-medium text-foreground">
              ملاحظات
            </label>
            <input
              id="ownerNotes"
              type="text"
              maxLength={400}
              value={ownerNotes}
              onChange={(e) => setOwnerNotes(e.target.value)}
              placeholder="بيان الإيداع أو السحب..."
              className={INPUT_CLASS}
            />
          </div>
        </form>
      </Modal>

      {/* Cancel Record Confirmation Modal */}
      <Modal
        open={Boolean(cancelTarget)}
        onClose={() => {
          if (!cancelRecordMutation.isPending) {
            setCancelTarget(null);
          }
        }}
        title="تأكيد إلغاء العملية"
        description={
          cancelTarget
            ? `سيتم إلغاء ${cancelTarget.label} بقيمة ${formatMoney(cancelTarget.amount, currencyLabel)} وعكس أثره على الخزنة.`
            : undefined
        }
        maxWidth="md"
        footer={
          <>
            <Button
              variant="outline"
              onClick={() => setCancelTarget(null)}
              disabled={cancelRecordMutation.isPending}
            >
              تراجع
            </Button>
            <Button
              type="submit"
              form="cancel-safe-record-form"
              variant="destructive"
              disabled={cancelRecordMutation.isPending}
            >
              {cancelRecordMutation.isPending ? 'جاري الإلغاء...' : 'تأكيد الإلغاء'}
            </Button>
          </>
        }
      >
        <form id="cancel-safe-record-form" onSubmit={handleConfirmCancel} className="space-y-4">
          {cancelError ? <ErrorAlert message={cancelError} /> : null}
          <div className="space-y-1.5">
            <label htmlFor="cancelSafeReason" className="block text-sm font-medium text-foreground">
              سبب الإلغاء (اختياري)
            </label>
            <input
              id="cancelSafeReason"
              type="text"
              maxLength={240}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="مثال: إدخال مبلغ أو خزنة بالخطأ"
              className={INPUT_CLASS}
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
