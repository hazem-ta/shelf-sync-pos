import {
  BUSINESS_PRESETS,
  BUSINESS_PRESET_DEFINITIONS,
  type BusinessPreset,
  type PrintFormat,
  type UpdateTenantSettingsInput,
} from '@shelf-sync/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  CreditCard,
  ImagePlus,
  Info,
  Loader2,
  Percent,
  Printer,
  ShieldAlert,
  Store,
  Trash2,
} from 'lucide-react';
import { type ChangeEvent, type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { updateTenantSettings, uploadAsset } from '@/lib/api';
import { useTenantSession } from '@/lib/tenant-session';
import { cn } from '@/lib/utils';

const TIMEZONE_OPTIONS = [
  { value: 'Africa/Cairo', label: 'القاهرة (Africa/Cairo)' },
  { value: 'Asia/Riyadh', label: 'الرياض (Asia/Riyadh)' },
  { value: 'Asia/Dubai', label: 'دبي (Asia/Dubai)' },
  { value: 'Asia/Kuwait', label: 'الكويت (Asia/Kuwait)' },
  { value: 'Asia/Amman', label: 'عمّان (Asia/Amman)' },
];

const INPUT_CLASS =
  'flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50';

function SettingsSessionBanner({
  clerkConfigured,
  isSignedIn,
  orgId,
}: {
  clerkConfigured: boolean;
  isSignedIn: boolean;
  orgId: string | null;
}) {
  if (!clerkConfigured) {
    return (
      <Card className="border-amber-200 bg-amber-50/70">
        <CardContent className="flex flex-wrap items-start justify-between gap-4 p-5 text-sm text-amber-900">
          <div className="flex items-start gap-3">
            <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div className="space-y-1">
              <p className="font-bold">لم يتم تفعيل المصادقة (Clerk غير مفعّل)</p>
              <p className="text-xs leading-relaxed text-amber-800 sm:text-sm">
                لتعديل وحفظ إعدادات المتجر، أضف مفتاح{' '}
                <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs" dir="ltr">
                  VITE_CLERK_PUBLISHABLE_KEY
                </code>{' '}
                في ملف{' '}
                <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs" dir="ltr">
                  .env.local
                </code>{' '}
                ثم سجّل الدخول.
              </p>
            </div>
          </div>
          <Link to="/sign-in" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            تعليمات التفعيل
          </Link>
        </CardContent>
      </Card>
    );
  }

  if (!isSignedIn) {
    return (
      <Card className="border-amber-200 bg-amber-50/70">
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5 text-sm text-amber-900">
          <div className="flex items-start gap-3">
            <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div className="space-y-0.5">
              <p className="font-bold">يلزم تسجيل الدخول لإدارة إعدادات المتجر</p>
              <p className="text-xs text-amber-800 sm:text-sm">
                سجّل الدخول بحسابك ثم اختر المتجر (المؤسسة) من الشريط العلوي.
              </p>
            </div>
          </div>
          <Link to="/sign-in" className={buttonVariants({ size: 'sm' })}>
            تسجيل الدخول
          </Link>
        </CardContent>
      </Card>
    );
  }

  if (!orgId) {
    return (
      <Card className="border-amber-200 bg-amber-50/70">
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5 text-sm text-amber-900">
          <div className="flex items-start gap-3">
            <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div className="space-y-0.5">
              <p className="font-bold">اختر المتجر (المؤسسة) أولاً</p>
              <p className="text-xs text-amber-800 sm:text-sm">
                استخدم محوّل المؤسسات في الشريط العلوي لتحديد المتجر النشط قبل تعديل الإعدادات.
              </p>
            </div>
          </div>
          <Link to="/onboarding" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            إعداد متجر جديد
          </Link>
        </CardContent>
      </Card>
    );
  }

  return null;
}

export function SettingsPage() {
  const { clerkConfigured, isSignedIn, orgId, getToken, tenantContext, isLoadingContext, can } =
    useTenantSession();
  const queryClient = useQueryClient();

  const [shopName, setShopName] = useState('');
  const [shopPhone, setShopPhone] = useState('');
  const [shopAddress, setShopAddress] = useState('');
  const [businessPreset, setBusinessPreset] = useState<BusinessPreset>('general_retail');
  const [timezone, setTimezone] = useState('Africa/Cairo');
  const [logoObjectKey, setLogoObjectKey] = useState<string | null>(null);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null);
  const [printFormat, setPrintFormat] = useState<PrintFormat>('thermal_80mm');
  const [taxEnabled, setTaxEnabled] = useState(false);
  const [taxPercentText, setTaxPercentText] = useState('0');
  const [cardSafeEnabled, setCardSafeEnabled] = useState(false);

  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const localObjectUrlRef = useRef<string | null>(null);

  function clearLocalObjectUrl() {
    if (localObjectUrlRef.current) {
      URL.revokeObjectURL(localObjectUrlRef.current);
      localObjectUrlRef.current = null;
    }
  }

  useEffect(() => {
    return () => {
      clearLocalObjectUrl();
    };
  }, []);

  useEffect(() => {
    if (!tenantContext) return;
    clearLocalObjectUrl();
    setShopName(tenantContext.settings.shopName || tenantContext.tenant.name);
    setShopPhone(tenantContext.settings.shopPhone ?? '');
    setShopAddress(tenantContext.settings.shopAddress ?? '');
    setBusinessPreset(tenantContext.tenant.businessPreset);
    setTimezone(tenantContext.settings.timezone || 'Africa/Cairo');
    setLogoObjectKey(tenantContext.settings.logoObjectKey);
    setLogoPreviewUrl(tenantContext.settings.logoUrl);
    setPrintFormat(tenantContext.settings.printFormat);
    setTaxEnabled(tenantContext.settings.taxEnabled);
    setTaxPercentText(
      String(Number(((tenantContext.settings.taxRateBps ?? 0) / 100).toFixed(2))),
    );
    setCardSafeEnabled(tenantContext.settings.cardSafeEnabled);
  }, [tenantContext]);

  const timezoneOptions = useMemo(() => {
    const exists = TIMEZONE_OPTIONS.some((tz) => tz.value === timezone);
    if (exists || !timezone) {
      return TIMEZONE_OPTIONS;
    }
    return [...TIMEZONE_OPTIONS, { value: timezone, label: timezone }];
  }, [timezone]);

  const saveMutation = useMutation({
    mutationFn: async (payload: UpdateTenantSettingsInput) => {
      const token = await getToken();
      if (!token) {
        throw new Error('تعذر الحصول على رمز المصادقة. يرجى تسجيل الدخول مرة أخرى.');
      }
      return updateTenantSettings(token, payload);
    },
    onSuccess: async () => {
      setValidationError(null);
      await queryClient.invalidateQueries({ queryKey: ['tenant-context'] });
      setSuccessMessage('تم حفظ إعدادات المتجر بنجاح.');
    },
    onError: (err) => {
      setSuccessMessage(null);
      setValidationError(err instanceof Error ? err.message : 'تعذر حفظ إعدادات المتجر');
    },
  });

  async function handleLogoSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setValidationError(null);
    setSuccessMessage(null);
    setIsUploadingLogo(true);
    try {
      const token = await getToken();
      if (!token) {
        throw new Error('تعذر الحصول على رمز المصادقة لرفع الشعار.');
      }
      const uploaded = await uploadAsset(token, 'logos', file);
      clearLocalObjectUrl();
      setLogoObjectKey(uploaded.objectKey);
      if (uploaded.url) {
        setLogoPreviewUrl(uploaded.url);
      } else {
        const objectUrl = URL.createObjectURL(file);
        localObjectUrlRef.current = objectUrl;
        setLogoPreviewUrl(objectUrl);
      }
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'تعذر رفع شعار المتجر');
    } finally {
      setIsUploadingLogo(false);
    }
  }

  function handleRemoveLogo() {
    clearLocalObjectUrl();
    setLogoObjectKey(null);
    setLogoPreviewUrl(null);
    setSuccessMessage(null);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setValidationError(null);
    setSuccessMessage(null);

    const trimmedName = shopName.trim();
    if (trimmedName.length < 2) {
      setValidationError('اسم المتجر مطلوب (حرفان على الأقل).');
      return;
    }

    let taxRateBps = 0;
    if (taxEnabled) {
      const parsedPercent = Number(taxPercentText);
      if (!Number.isFinite(parsedPercent) || parsedPercent < 0 || parsedPercent > 50) {
        setValidationError('نسبة الضريبة يجب أن تكون بين 0% و 50%.');
        return;
      }
      taxRateBps = Math.round(parsedPercent * 100);
    }

    const payload: UpdateTenantSettingsInput = {
      shopName: trimmedName,
      shopPhone: shopPhone.trim(),
      shopAddress: shopAddress.trim(),
      businessPreset,
      timezone,
      logoObjectKey,
      printFormat,
      taxEnabled,
      taxRateBps,
      cardSafeEnabled,
    };

    saveMutation.mutate(payload);
  }

  if (!clerkConfigured || !isSignedIn || !orgId) {
    return (
      <div className="space-y-4">
        <SettingsSessionBanner
          clerkConfigured={clerkConfigured}
          isSignedIn={isSignedIn}
          orgId={orgId}
        />
      </div>
    );
  }

  if (isLoadingContext && !tenantContext) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          جاري تحميل إعدادات المتجر...
        </CardContent>
      </Card>
    );
  }

  if (tenantContext && !can('settings:manage')) {
    return (
      <Card className="border-red-200 bg-red-50/70">
        <CardContent className="flex items-start gap-3 p-6 text-sm text-red-900">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
          <div className="space-y-1">
            <p className="font-bold">ليس لديك صلاحية تعديل إعدادات المتجر</p>
            <p className="text-xs text-red-800 sm:text-sm">
              هذه الصفحة مخصصة لمالك المتجر أو من يملك صلاحية إدارة الإعدادات فقط.
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  const parsedTaxPercent = Number(taxPercentText);
  const previewBps =
    taxEnabled && Number.isFinite(parsedTaxPercent) && parsedTaxPercent >= 0
      ? Math.round(parsedTaxPercent * 100)
      : 0;

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-border bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Badge variant="secondary">إعدادات المتجر</Badge>
              {tenantContext ? (
                <Badge variant="outline" dir="ltr" className="font-mono text-[11px]">
                  {tenantContext.tenant.slug}
                </Badge>
              ) : null}
            </div>
            <h2 className="text-xl font-bold text-foreground sm:text-2xl">
              تخصيص المتجر والفواتير والخزن
            </h2>
            <p className="text-xs text-muted-foreground sm:text-sm">
              حدّث هوية المتجر الظاهرة على المطبوعات، وتنسيق الفواتير، والضريبة، وخزنة البطاقات.
            </p>
          </div>
        </div>
      </section>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Section 1: Store Identity & Logo */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Store className="h-5 w-5 text-primary" />
              هوية المتجر والشعار
            </CardTitle>
            <CardDescription>
              تظهر هذه البيانات في الشريط الجانبي وترويسة الفواتير وكشوف الحساب المطبوعة.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-6">
            {/* Logo Uploader */}
            <div className="flex flex-col gap-4 rounded-xl border border-border bg-muted/30 p-4 sm:flex-row sm:items-center">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-card">
                {logoPreviewUrl ? (
                  <img
                    src={logoPreviewUrl}
                    alt={shopName || 'شعار المتجر'}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <Store className="h-8 w-8 text-primary/70" />
                )}
              </div>

              <div className="flex-1 space-y-2">
                <div>
                  <p className="text-sm font-bold text-foreground">شعار المتجر</p>
                  <p className="text-xs text-muted-foreground">
                    يفضل صورة مربعة بصيغة PNG أو JPG أو WebP لتظهر بوضوح في الفواتير.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={handleLogoSelected}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isUploadingLogo}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {isUploadingLogo ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        جاري رفع الشعار...
                      </>
                    ) : (
                      <>
                        <ImagePlus className="h-3.5 w-3.5" />
                        {logoPreviewUrl ? 'تغيير الشعار' : 'رفع شعار'}
                      </>
                    )}
                  </Button>
                  {logoPreviewUrl || logoObjectKey ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-destructive hover:text-destructive"
                      onClick={handleRemoveLogo}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      إزالة الشعار
                    </Button>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <label htmlFor="settings-shopName" className="block text-sm font-medium text-foreground">
                  اسم المتجر <span className="text-destructive">*</span>
                </label>
                <input
                  id="settings-shopName"
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  placeholder="مثال: مؤسسة النور للتجارة"
                  className={INPUT_CLASS}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="settings-shopPhone" className="block text-sm font-medium text-foreground">
                  رقم هاتف المتجر
                </label>
                <input
                  id="settings-shopPhone"
                  type="tel"
                  dir="ltr"
                  maxLength={32}
                  value={shopPhone}
                  onChange={(e) => setShopPhone(e.target.value)}
                  placeholder="01012345678"
                  className={cn(INPUT_CLASS, 'text-right tabular-nums')}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="settings-timezone"
                  className="flex items-center gap-1.5 text-sm font-medium text-foreground"
                >
                  <Clock className="h-4 w-4 text-muted-foreground" />
                  المنطقة الزمنية
                </label>
                <select
                  id="settings-timezone"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className={INPUT_CLASS}
                >
                  {timezoneOptions.map((tz) => (
                    <option key={tz.value} value={tz.value}>
                      {tz.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="settings-businessPreset"
                  className="block text-sm font-medium text-foreground"
                >
                  نوع نشاط المتجر
                </label>
                <select
                  id="settings-businessPreset"
                  value={businessPreset}
                  onChange={(e) => setBusinessPreset(e.target.value as BusinessPreset)}
                  className={INPUT_CLASS}
                >
                  {BUSINESS_PRESETS.map((presetId) => (
                    <option key={presetId} value={presetId}>
                      {BUSINESS_PRESET_DEFINITIONS[presetId].labelAr}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-muted-foreground">
                  {BUSINESS_PRESET_DEFINITIONS[businessPreset].descriptionAr}
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="settings-shopAddress"
                  className="block text-sm font-medium text-foreground"
                >
                  عنوان المتجر
                </label>
                <input
                  id="settings-shopAddress"
                  type="text"
                  maxLength={240}
                  value={shopAddress}
                  onChange={(e) => setShopAddress(e.target.value)}
                  placeholder="المدينة، الشارع، رقم المحل"
                  className={INPUT_CLASS}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Section 2: Invoices, Tax & Safes */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Printer className="h-5 w-5 text-primary" />
              الفواتير والضريبة والخزن
            </CardTitle>
            <CardDescription>
              ضبط مقاس الطباعة الافتراضي، حساب الضريبة على الفواتير، وتفعيل خزنة البطاقات.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-6">
            {/* Print Format */}
            <div className="space-y-2">
              <span className="block text-sm font-medium text-foreground">تنسيق طباعة الفواتير</span>
              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setPrintFormat('thermal_80mm')}
                  aria-pressed={printFormat === 'thermal_80mm'}
                  className={cn(
                    'rounded-lg border p-3.5 text-right transition-colors',
                    printFormat === 'thermal_80mm'
                      ? 'border-primary bg-primary/5 ring-1 ring-primary'
                      : 'border-border bg-card hover:bg-muted/30',
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-foreground">إيصال حراري 80mm</span>
                    {printFormat === 'thermal_80mm' ? (
                      <CheckCircle2 className="h-4 w-4 text-primary" />
                    ) : null}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    مثالي لطابعات الكاشير السريعة ومحلات التجزئة والسوبرماركت.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setPrintFormat('a4')}
                  aria-pressed={printFormat === 'a4'}
                  className={cn(
                    'rounded-lg border p-3.5 text-right transition-colors',
                    printFormat === 'a4'
                      ? 'border-primary bg-primary/5 ring-1 ring-primary'
                      : 'border-border bg-card hover:bg-muted/30',
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-foreground">فاتورة A4 كاملة</span>
                    {printFormat === 'a4' ? (
                      <CheckCircle2 className="h-4 w-4 text-primary" />
                    ) : null}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    مناسبة للجملة والتوزيع وكشوف الحسابات التفصيلية.
                  </p>
                </button>
              </div>
            </div>

            {/* Tax */}
            <div className="space-y-4 rounded-xl border border-border bg-muted/30 p-4">
              <div className="flex items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <label
                    htmlFor="settings-taxEnabled"
                    className="flex cursor-pointer items-center gap-1.5 text-sm font-bold text-foreground"
                  >
                    <Percent className="h-4 w-4 text-primary" />
                    تفعيل ضريبة القيمة المضافة
                  </label>
                  <p className="text-xs text-muted-foreground">
                    إضافة نسبة ضريبة ثابتة تلقائياً على الفواتير الجديدة.
                  </p>
                </div>

                <input
                  id="settings-taxEnabled"
                  type="checkbox"
                  checked={taxEnabled}
                  onChange={(e) => setTaxEnabled(e.target.checked)}
                  className="h-5 w-5 cursor-pointer accent-primary"
                />
              </div>

              {taxEnabled ? (
                <div className="max-w-xs space-y-1.5 border-t border-border/70 pt-3">
                  <label
                    htmlFor="settings-taxPercent"
                    className="block text-xs font-medium text-foreground"
                  >
                    نسبة الضريبة (%)
                  </label>
                  <div className="relative flex items-center">
                    <input
                      id="settings-taxPercent"
                      type="number"
                      min={0}
                      max={50}
                      step="0.01"
                      dir="ltr"
                      value={taxPercentText}
                      onChange={(e) => setTaxPercentText(e.target.value)}
                      className={cn(INPUT_CLASS, 'pl-10 text-right tabular-nums')}
                    />
                    <span className="pointer-events-none absolute left-3 text-sm font-bold text-muted-foreground">
                      %
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground tabular-nums">
                    تُحفظ محاسبياً كـ{' '}
                    <span dir="ltr" className="font-mono font-bold text-foreground">
                      {previewBps}
                    </span>{' '}
                    نقطة أساس (basis points) بدون كسور عشرية.
                  </p>
                </div>
              ) : null}
            </div>

            {/* Card Safe Toggle */}
            <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-muted/30 p-4">
              <div className="space-y-0.5">
                <label
                  htmlFor="settings-cardSafeEnabled"
                  className="flex cursor-pointer items-center gap-1.5 text-sm font-bold text-foreground"
                >
                  <CreditCard className="h-4 w-4 text-primary" />
                  تفعيل خزنة البطاقات / الفيزا
                </label>
                <p className="text-xs text-muted-foreground">
                  إتاحة خزنة الدفع بالبطاقات البنكية (الفيزا/الماستركارد) في نقطة البيع والتحصيلات
                  وإدارة الخزن.
                </p>
              </div>

              <input
                id="settings-cardSafeEnabled"
                type="checkbox"
                checked={cardSafeEnabled}
                onChange={(e) => setCardSafeEnabled(e.target.checked)}
                className="h-5 w-5 cursor-pointer accent-primary"
              />
            </div>
          </CardContent>
        </Card>

        {validationError ? (
          <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{validationError}</span>
          </div>
        ) : null}

        {successMessage ? (
          <div className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>{successMessage}</span>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 shadow-sm">
          <p className="text-xs text-muted-foreground">
            تُسجّل التغييرات فوراً لجميع جلسات العمل النشطة داخل المتجر.
          </p>
          <Button
            type="submit"
            size="lg"
            disabled={saveMutation.isPending || isUploadingLogo}
          >
            {saveMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                جاري الحفظ...
              </>
            ) : (
              'حفظ الإعدادات'
            )}
          </Button>
        </div>
      </form>
    </div>
  );
}
