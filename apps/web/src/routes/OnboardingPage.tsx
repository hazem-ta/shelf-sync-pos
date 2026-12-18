import { useAuth } from '@clerk/clerk-react';
import {
  BUSINESS_PRESETS,
  BUSINESS_PRESET_DEFINITIONS,
  type BusinessPreset,
  type CompleteOnboardingInput,
  type PrintFormat,
} from '@shelf-sync/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Info,
  Percent,
  Printer,
  Sparkles,
  Store,
} from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { completeOnboarding } from '@/lib/api';
import { isClerkConfigured } from '@/lib/clerk';
import { cn } from '@/lib/utils';

const TIMEZONE_OPTIONS = [
  { value: 'Africa/Cairo', label: 'القاهرة (Africa/Cairo)' },
  { value: 'Asia/Riyadh', label: 'الرياض (Asia/Riyadh)' },
  { value: 'Asia/Dubai', label: 'دبي (Asia/Dubai)' },
  { value: 'Asia/Kuwait', label: 'الكويت (Asia/Kuwait)' },
  { value: 'Asia/Amman', label: 'عمّان (Asia/Amman)' },
];

interface OnboardingWizardProps {
  clerkConfigured: boolean;
  isSignedIn: boolean;
  isSubmitting: boolean;
  errorMessage: string | null;
  onSubmitPayload: (payload: CompleteOnboardingInput) => void;
}

function OnboardingWizard({
  clerkConfigured,
  isSignedIn,
  isSubmitting,
  errorMessage,
  onSubmitPayload,
}: OnboardingWizardProps) {
  const [businessPreset, setBusinessPreset] = useState<BusinessPreset>('general_retail');
  const [shopName, setShopName] = useState('');
  const [shopPhone, setShopPhone] = useState('');
  const [shopAddress, setShopAddress] = useState('');
  const [printFormat, setPrintFormat] = useState<PrintFormat>(
    BUSINESS_PRESET_DEFINITIONS.general_retail.defaultPrintFormat,
  );
  const [taxEnabled, setTaxEnabled] = useState(false);
  const [taxPercentText, setTaxPercentText] = useState('14');
  const [timezone, setTimezone] = useState('Africa/Cairo');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [previewNotice, setPreviewNotice] = useState<string | null>(null);

  const selectedPresetDef = BUSINESS_PRESET_DEFINITIONS[businessPreset];

  function handleSelectPreset(preset: BusinessPreset) {
    setBusinessPreset(preset);
    setPrintFormat(BUSINESS_PRESET_DEFINITIONS[preset].defaultPrintFormat);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setValidationError(null);
    setPreviewNotice(null);

    const trimmedName = shopName.trim();
    if (trimmedName.length < 2) {
      setValidationError('يرجى إدخال اسم المتجر (حرفين على الأقل).');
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

    if (!clerkConfigured) {
      setPreviewNotice(
        'تمت معاينة الإعدادات بنجاح. لحفظ الإعدادات على الخادم، أضف VITE_CLERK_PUBLISHABLE_KEY في ملف .env.local ثم سجّل الدخول.',
      );
      return;
    }

    if (!isSignedIn) {
      setValidationError('يرجى تسجيل الدخول أولاً قبل حفظ إعدادات المتجر.');
      return;
    }

    onSubmitPayload({
      shopName: trimmedName,
      shopPhone: shopPhone.trim(),
      shopAddress: shopAddress.trim(),
      businessPreset,
      timezone,
      currencyCode: 'EGP',
      currencyLabel: 'ج.م',
      printFormat,
      taxEnabled,
      taxRateBps,
    });
  }

  const displayedError = validationError ?? errorMessage;

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-border bg-card p-6 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <Badge variant="secondary">
              <Sparkles className="h-3.5 w-3.5" />
              معالج إعداد المتجر
            </Badge>
            <h2 className="text-2xl font-bold text-foreground">تهيئة متجرك الجديد</h2>
            <p className="text-sm text-muted-foreground">
              اختر نشاط المتجر لتجهيز الوحدات الافتراضية وتنسيق الفواتير والضريبة تلقائياً.
            </p>
          </div>
          <Link to="/" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            العودة إلى الرئيسية
          </Link>
        </div>
      </section>

      {!clerkConfigured ? (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div className="space-y-1">
            <p className="font-bold">وضع المعاينة التفاعلية (Clerk غير مفعّل)</p>
            <p className="text-xs leading-relaxed text-amber-800 sm:text-sm">
              يمكنك استعراض قوالب الأنشطة وتجربة جميع الحقول هنا. لحفظ الإعدادات فعلياً في قاعدة
              البيانات عبر الـ API، أضف مفتاح{' '}
              <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs" dir="ltr">
                VITE_CLERK_PUBLISHABLE_KEY
              </code>{' '}
              في <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs" dir="ltr">.env.local</code>.
            </p>
          </div>
        </div>
      ) : !isSignedIn ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <div className="flex items-start gap-3">
            <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div>
              <p className="font-bold">يلزم تسجيل الدخول لحفظ إعدادات المتجر</p>
              <p className="text-xs text-amber-800 sm:text-sm">
                سجّل الدخول واختر المتجر (المؤسسة) من الشريط العلوي لإكمال التهيئة.
              </p>
            </div>
          </div>
          <Link to="/sign-in" className={buttonVariants({ size: 'sm' })}>
            تسجيل الدخول
          </Link>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Store className="h-5 w-5 text-primary" />
              1. اختر نوع نشاط المتجر
            </CardTitle>
            <CardDescription>
              يحدد القالب وحدات القياس الافتراضية، التصنيفات المقترحة، وتنسيق الطباعة الأنسب لنشاطك.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {BUSINESS_PRESETS.map((presetId) => {
                const preset = BUSINESS_PRESET_DEFINITIONS[presetId];
                const isSelected = businessPreset === presetId;

                return (
                  <button
                    key={presetId}
                    type="button"
                    onClick={() => handleSelectPreset(presetId)}
                    aria-pressed={isSelected}
                    className={cn(
                      'flex flex-col justify-between rounded-xl border p-4 text-right transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      isSelected
                        ? 'border-primary bg-primary/5 ring-1 ring-primary shadow-sm'
                        : 'border-border bg-card hover:border-primary/40 hover:bg-muted/30',
                    )}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-bold text-foreground">{preset.labelAr}</span>
                        {isSelected ? (
                          <CheckCircle2 className="h-5 w-5 shrink-0 text-primary" />
                        ) : null}
                      </div>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {preset.descriptionAr}
                      </p>
                    </div>

                    <div className="mt-4 space-y-1.5 border-t border-border/60 pt-3">
                      <span className="block text-[11px] font-medium text-muted-foreground">
                        الوحدات الافتراضية:
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {preset.defaultUnits.map((unit) => (
                          <Badge
                            key={unit}
                            variant={isSelected ? 'default' : 'secondary'}
                            className="text-[11px] px-2 py-0.5"
                          >
                            {unit}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>2. بيانات المتجر الأساسية</CardTitle>
            <CardDescription>
              تظهر هذه البيانات في ترويسة الفواتير المطبوعة وكشوف حسابات العملاء والموردين.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="shopName" className="block text-sm font-medium text-foreground">
                اسم المتجر <span className="text-destructive">*</span>
              </label>
              <input
                id="shopName"
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                placeholder="مثال: مؤسسة النور للأدوات الكهربائية"
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="shopPhone" className="block text-sm font-medium text-foreground">
                رقم الهاتف
              </label>
              <input
                id="shopPhone"
                type="tel"
                dir="ltr"
                maxLength={32}
                value={shopPhone}
                onChange={(e) => setShopPhone(e.target.value)}
                placeholder="01012345678"
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-right text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="timezone" className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                <Clock className="h-4 w-4 text-muted-foreground" />
                المنطقة الزمنية
              </label>
              <select
                id="timezone"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {TIMEZONE_OPTIONS.map((tz) => (
                  <option key={tz.value} value={tz.value}>
                    {tz.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="shopAddress" className="block text-sm font-medium text-foreground">
                العنوان
              </label>
              <input
                id="shopAddress"
                type="text"
                maxLength={240}
                value={shopAddress}
                onChange={(e) => setShopAddress(e.target.value)}
                placeholder="المدينة، الشارع، رقم المحل"
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Printer className="h-5 w-5 text-primary" />
              3. إعدادات الطباعة والضريبة
            </CardTitle>
            <CardDescription>
              يمكنك تعديل هذه الإعدادات لاحقاً في أي وقت من صفحة الإعدادات.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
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
                    <span className="font-bold text-sm text-foreground">إيصال حراري 80mm</span>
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
                    <span className="font-bold text-sm text-foreground">فاتورة A4 كاملة</span>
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

            <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <label
                    htmlFor="taxEnabled"
                    className="flex items-center gap-1.5 text-sm font-bold text-foreground cursor-pointer"
                  >
                    <Percent className="h-4 w-4 text-primary" />
                    تفعيل ضريبة القيمة المضافة
                  </label>
                  <p className="text-xs text-muted-foreground">
                    إضافة نسبة ضريبة ثابتة تلقائياً على الفواتير الصادرة.
                  </p>
                </div>

                <input
                  id="taxEnabled"
                  type="checkbox"
                  checked={taxEnabled}
                  onChange={(e) => setTaxEnabled(e.target.checked)}
                  className="h-5 w-5 accent-primary cursor-pointer"
                />
              </div>

              {taxEnabled ? (
                <div className="space-y-1.5 max-w-xs">
                  <label htmlFor="taxPercent" className="block text-xs font-medium text-foreground">
                    نسبة الضريبة (%)
                  </label>
                  <div className="relative flex items-center">
                    <input
                      id="taxPercent"
                      type="number"
                      min={0}
                      max={50}
                      step="0.5"
                      dir="ltr"
                      value={taxPercentText}
                      onChange={(e) => setTaxPercentText(e.target.value)}
                      className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 pl-10 text-right text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    <span className="pointer-events-none absolute left-3 text-sm font-bold text-muted-foreground">
                      %
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    مثال: 14% تُحفظ محاسبياً كـ 1400 نقطة أساس (basis points) بدون كسور عشرية.
                  </p>
                </div>
              ) : null}
            </div>
          </CardContent>
        </Card>

        {displayedError ? (
          <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{displayedError}</span>
          </div>
        ) : null}

        {previewNotice ? (
          <div className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>{previewNotice}</span>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
          <div className="text-xs text-muted-foreground">
            القالب المختار:{' '}
            <span className="font-bold text-foreground">{selectedPresetDef.labelAr}</span>
          </div>
          <Button type="submit" size="lg" disabled={isSubmitting}>
            {isSubmitting ? 'جاري حفظ إعدادات المتجر...' : 'حفظ وإكمال الإعداد'}
          </Button>
        </div>
      </form>
    </div>
  );
}

function ClerkOnboardingPage() {
  const { getToken, isSignedIn } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async (payload: CompleteOnboardingInput) => {
      const token = await getToken();
      if (!token) {
        throw new Error('تعذر الحصول على رمز المصادقة. يرجى تسجيل الدخول مرة أخرى.');
      }
      return completeOnboarding(token, payload);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['tenant-context'] });
      await navigate({ to: '/' });
    },
  });

  return (
    <OnboardingWizard
      clerkConfigured
      isSignedIn={Boolean(isSignedIn)}
      isSubmitting={mutation.isPending}
      errorMessage={mutation.error instanceof Error ? mutation.error.message : null}
      onSubmitPayload={(payload) => mutation.mutate(payload)}
    />
  );
}

export function OnboardingPage() {
  if (isClerkConfigured) {
    return <ClerkOnboardingPage />;
  }

  return (
    <OnboardingWizard
      clerkConfigured={false}
      isSignedIn={false}
      isSubmitting={false}
      errorMessage={null}
      onSubmitPayload={() => {}}
    />
  );
}
