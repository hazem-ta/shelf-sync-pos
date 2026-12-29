import {
  type CategoryResponse,
  type CreateProductInput,
  formatMoney,
  formatStockDisplay,
  moneyInput,
  normalizeName,
  type OpeningStockItemInput,
  parseMoney,
  parseWholeQty,
  type ProductResponse,
  type UnitResponse,
  type UpdateProductInput,
} from '@shelf-sync/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  AlertTriangle,
  Boxes,
  Calculator,
  Check,
  CheckCircle2,
  Edit3,
  FolderTree,
  ImagePlus,
  Info,
  Loader2,
  Package,
  Plus,
  Power,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { type ChangeEvent, type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Modal } from '@/components/ui/modal';
import {
  createCategory,
  createIdempotencyKey,
  createProduct,
  createUnit,
  fetchCategories,
  fetchProducts,
  fetchUnits,
  submitOpeningStock,
  updateCategory,
  updateProduct,
  uploadAsset,
} from '@/lib/api';
import { useTenantSession } from '@/lib/tenant-session';
import { cn } from '@/lib/utils';

const INPUT_CLASS =
  'flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50';

const TEXTAREA_CLASS =
  'flex min-h-[76px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50';

function SessionGateBanner({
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
                لعرض وإدارة الأصناف والوحدات، أضف مفتاح{' '}
                <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs" dir="ltr">
                  VITE_CLERK_PUBLISHABLE_KEY
                </code>{' '}
                في ملف{' '}
                <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs" dir="ltr">
                  .env.local
                </code>{' '}
                ثم أعد تشغيل الواجهة.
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
              <p className="font-bold">يلزم تسجيل الدخول للوصول إلى كتالوج المنتجات</p>
              <p className="text-xs text-amber-800 sm:text-sm">
                سجّل الدخول بحسابك ثم اختر المتجر لعرض الأصناف والمخزون.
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
                استخدم محوّل المؤسسات في الشريط العلوي لتحديد المتجر النشط أو إنشاء متجر جديد قبل
                إدارة المنتجات.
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

interface ProductFormModalProps {
  open: boolean;
  onClose: () => void;
  editingProduct: ProductResponse | null;
  categories: CategoryResponse[];
  units: UnitResponse[];
  currencyLabel: string;
  getToken: () => Promise<string | null>;
  onSaved: (message: string) => void;
}

function ProductFormModal({
  open,
  onClose,
  editingProduct,
  categories,
  units,
  currencyLabel,
  getToken,
  onSaved,
}: ProductFormModalProps) {
  const queryClient = useQueryClient();
  const isEditing = editingProduct !== null;

  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [company, setCompany] = useState('');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [minorUnitLabel, setMinorUnitLabel] = useState('');
  const [minorSellPriceText, setMinorSellPriceText] = useState('');
  const [dualUnitEnabled, setDualUnitEnabled] = useState(false);
  const [majorUnitLabel, setMajorUnitLabel] = useState('');
  const [majorFactorText, setMajorFactorText] = useState('');
  const [majorSellPriceText, setMajorSellPriceText] = useState('');
  const [unitCostText, setUnitCostText] = useState('0.00');
  const [lowStockThresholdText, setLowStockThresholdText] = useState('0');
  const [notes, setNotes] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [imageObjectKey, setImageObjectKey] = useState<string | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const localObjectUrlRef = useRef<string | null>(null);
  const unitsRef = useRef(units);
  unitsRef.current = units;

  function clearLocalObjectUrl() {
    if (localObjectUrlRef.current) {
      URL.revokeObjectURL(localObjectUrlRef.current);
      localObjectUrlRef.current = null;
    }
  }

  useEffect(() => {
    if (!open) {
      clearLocalObjectUrl();
      return;
    }

    setFormError(null);
    if (editingProduct) {
      const hasDualUnit = Boolean(
        editingProduct.majorUnitLabel &&
          editingProduct.majorFactor &&
          editingProduct.majorFactor >= 2,
      );
      setName(editingProduct.name);
      setCategoryId(editingProduct.categoryId ?? '');
      setCompany(editingProduct.company ?? '');
      setSku(editingProduct.sku ?? '');
      setBarcode(editingProduct.barcode ?? '');
      setMinorUnitLabel(editingProduct.minorUnitLabel);
      setMinorSellPriceText(moneyInput(editingProduct.minorSellPrice));
      setDualUnitEnabled(hasDualUnit);
      setMajorUnitLabel(editingProduct.majorUnitLabel ?? '');
      setMajorFactorText(
        editingProduct.majorFactor !== null ? String(editingProduct.majorFactor) : '',
      );
      setMajorSellPriceText(
        editingProduct.majorSellPrice !== null ? moneyInput(editingProduct.majorSellPrice) : '',
      );
      setUnitCostText(moneyInput(editingProduct.unitCost ?? 0));
      setLowStockThresholdText(String(editingProduct.lowStockThreshold ?? 0));
      setNotes(editingProduct.notes ?? '');
      setIsActive(editingProduct.isActive);
      setImageObjectKey(editingProduct.imageObjectKey);
      setImagePreviewUrl(editingProduct.imageUrl);
    } else {
      setName('');
      setCategoryId('');
      setCompany('');
      setSku('');
      setBarcode('');
      setMinorUnitLabel(unitsRef.current[0]?.name ?? 'قطعة');
      setMinorSellPriceText('');
      setDualUnitEnabled(false);
      setMajorUnitLabel('');
      setMajorFactorText('');
      setMajorSellPriceText('');
      setUnitCostText('0.00');
      setLowStockThresholdText('0');
      setNotes('');
      setIsActive(true);
      setImageObjectKey(null);
      setImagePreviewUrl(null);
    }
  }, [open, editingProduct]);

  useEffect(() => {
    return () => {
      clearLocalObjectUrl();
    };
  }, []);

  const selectableCategories = useMemo(() => {
    return categories.filter((c) => c.isActive || c.id === categoryId);
  }, [categories, categoryId]);

  const mutation = useMutation({
    mutationFn: async (payload: CreateProductInput | UpdateProductInput) => {
      const token = await getToken();
      if (!token) {
        throw new Error('تعذر الحصول على رمز المصادقة. يرجى تسجيل الدخول مرة أخرى.');
      }
      if (editingProduct) {
        return updateProduct(token, editingProduct.id, payload as UpdateProductInput);
      }
      return createProduct(token, payload as CreateProductInput);
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['catalog', 'products'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] }),
        queryClient.invalidateQueries({ queryKey: ['reports-overview'] }),
      ]);
      onSaved(isEditing ? 'تم تحديث بيانات الصنف بنجاح.' : 'تمت إضافة الصنف الجديد بنجاح.');
      onClose();
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : 'تعذر حفظ بيانات الصنف');
    },
  });

  async function handleImageSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setFormError(null);
    setIsUploadingImage(true);
    try {
      const token = await getToken();
      if (!token) {
        throw new Error('تعذر الحصول على رمز المصادقة لرفع الصورة.');
      }
      const uploaded = await uploadAsset(token, 'products', file);
      clearLocalObjectUrl();
      setImageObjectKey(uploaded.objectKey);
      if (uploaded.url) {
        setImagePreviewUrl(uploaded.url);
      } else {
        const objectUrl = URL.createObjectURL(file);
        localObjectUrlRef.current = objectUrl;
        setImagePreviewUrl(objectUrl);
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'تعذر رفع صورة الصنف');
    } finally {
      setIsUploadingImage(false);
    }
  }

  function handleRemoveImage() {
    clearLocalObjectUrl();
    setImageObjectKey(null);
    setImagePreviewUrl(null);
  }

  function handleAutoCalculateMajorPrice() {
    setFormError(null);
    const minorPiastres = parseMoney(minorSellPriceText);
    if (minorPiastres === null) {
      setFormError('أدخل سعر بيع الوحدة الصغرى بشكل صحيح أولاً لحساب سعر الوحدة الكبرى.');
      return;
    }
    const factor = parseWholeQty(majorFactorText, { min: 2 });
    if (factor === null) {
      setFormError('أدخل معامل التحويل (رقم صحيح 2 فأكثر) أولاً لحساب سعر الوحدة الكبرى.');
      return;
    }
    const totalPiastres = minorPiastres * factor;
    if (!Number.isSafeInteger(totalPiastres)) {
      setFormError('قيمة السعر المحسوبة تتجاوز الحد المسموح.');
      return;
    }
    setMajorSellPriceText(moneyInput(totalPiastres));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setFormError('اسم الصنف مطلوب (حرفان على الأقل).');
      return;
    }

    const trimmedMinorUnit = minorUnitLabel.trim();
    if (!trimmedMinorUnit) {
      setFormError('يرجى تحديد الوحدة الصغرى للصنف.');
      return;
    }

    const minorSellPrice = parseMoney(minorSellPriceText);
    if (minorSellPrice === null) {
      setFormError('سعر بيع الوحدة الصغرى غير صالح. أدخل رقماً صحيحاً أو بكسور قرشين بحد أقصى.');
      return;
    }

    const unitCost = unitCostText.trim() === '' ? 0 : parseMoney(unitCostText);
    if (unitCost === null) {
      setFormError('سعر التكلفة غير صالح.');
      return;
    }

    const lowStockThreshold =
      lowStockThresholdText.trim() === ''
        ? 0
        : parseWholeQty(lowStockThresholdText, { min: 0 });
    if (lowStockThreshold === null) {
      setFormError('حد التنبيه للنواقص يجب أن يكون عدداً صحيحاً (0 فأكثر).');
      return;
    }

    let resolvedMajorLabel: string | null = null;
    let resolvedMajorFactor: number | null = null;
    let resolvedMajorSellPrice: number | null = null;

    if (dualUnitEnabled) {
      const trimmedMajor = majorUnitLabel.trim();
      if (!trimmedMajor) {
        setFormError('يرجى إدخال اسم الوحدة الكبرى عند تفعيلها.');
        return;
      }
      if (normalizeName(trimmedMajor) === normalizeName(trimmedMinorUnit)) {
        setFormError('يجب أن تختلف الوحدة الكبرى عن الوحدة الصغرى.');
        return;
      }
      const parsedFactor = parseWholeQty(majorFactorText, { min: 2 });
      if (parsedFactor === null) {
        setFormError('معامل الوحدة الكبرى يجب أن يكون عدداً صحيحاً يساوي 2 على الأقل.');
        return;
      }
      if (majorSellPriceText.trim() !== '') {
        const parsedMajorPrice = parseMoney(majorSellPriceText);
        if (parsedMajorPrice === null) {
          setFormError('سعر بيع الوحدة الكبرى غير صالح.');
          return;
        }
        resolvedMajorSellPrice = parsedMajorPrice;
      }
      resolvedMajorLabel = trimmedMajor;
      resolvedMajorFactor = parsedFactor;
    }

    const basePayload: CreateProductInput = {
      name: trimmedName,
      categoryId: categoryId || null,
      company: company.trim(),
      sku: sku.trim() || null,
      barcode: barcode.trim() || null,
      minorUnitLabel: trimmedMinorUnit,
      majorUnitLabel: resolvedMajorLabel,
      majorFactor: resolvedMajorFactor,
      minorSellPrice,
      majorSellPrice: resolvedMajorSellPrice,
      unitCost,
      lowStockThreshold,
      imageObjectKey,
      notes: notes.trim(),
    };

    if (isEditing) {
      const updatePayload: UpdateProductInput = {
        ...basePayload,
        isActive,
      };
      mutation.mutate(updatePayload);
    } else {
      mutation.mutate(basePayload);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? 'تعديل بيانات الصنف' : 'إضافة صنف جديد'}
      description={
        isEditing
          ? 'تحديث الأسعار، الوحدات، حد النواقص، وصورة الصنف.'
          : 'أدخل بيانات الصنف والأسعار والوحدات لإضافته إلى كتالوج المتجر.'
      }
      maxWidth="2xl"
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
            إلغاء
          </Button>
          <Button
            type="submit"
            form="product-form"
            disabled={mutation.isPending || isUploadingImage}
          >
            {mutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {isEditing ? 'جاري التحديث...' : 'جاري الحفظ...'}
              </>
            ) : isEditing ? (
              'تحديث الصنف'
            ) : (
              'حفظ الصنف'
            )}
          </Button>
        </>
      }
    >
      <form id="product-form" onSubmit={handleSubmit} className="space-y-5">
        {/* Image & Primary Info */}
        <div className="flex flex-col gap-4 rounded-xl border border-border bg-muted/30 p-4 sm:flex-row sm:items-center">
          <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-card">
            {imagePreviewUrl ? (
              <img
                src={imagePreviewUrl}
                alt={name || 'صورة الصنف'}
                className="h-full w-full object-cover"
              />
            ) : (
              <Package className="h-8 w-8 text-muted-foreground" />
            )}
          </div>
          <div className="flex-1 space-y-2">
            <div>
              <p className="text-sm font-bold text-foreground">صورة الصنف (اختياري)</p>
              <p className="text-xs text-muted-foreground">
                يدعم صيغ PNG أو JPG أو WebP لتسهيل التعرف السريع على الصنف في نقطة البيع.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={handleImageSelected}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isUploadingImage}
                onClick={() => fileInputRef.current?.click()}
              >
                {isUploadingImage ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    جاري الرفع...
                  </>
                ) : (
                  <>
                    <ImagePlus className="h-3.5 w-3.5" />
                    {imagePreviewUrl ? 'تغيير الصورة' : 'رفع صورة'}
                  </>
                )}
              </Button>
              {imagePreviewUrl || imageObjectKey ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-destructive hover:text-destructive"
                  onClick={handleRemoveImage}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  إزالة الصورة
                </Button>
              ) : null}
            </div>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <label htmlFor="product-name" className="block text-sm font-medium text-foreground">
              اسم الصنف <span className="text-destructive">*</span>
            </label>
            <input
              id="product-name"
              type="text"
              required
              minLength={2}
              maxLength={160}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثال: كابل كهرباء السويدي 3 مم"
              className={INPUT_CLASS}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="product-category" className="block text-sm font-medium text-foreground">
              الفئة
            </label>
            <select
              id="product-category"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className={INPUT_CLASS}
            >
              <option value="">بدون فئة</option>
              {selectableCategories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                  {!cat.isActive ? ' (معطلة)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="product-company" className="block text-sm font-medium text-foreground">
              الشركة / العلامة التجارية
            </label>
            <input
              id="product-company"
              type="text"
              maxLength={120}
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="مثال: السويدي / جهينة"
              className={INPUT_CLASS}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="product-sku" className="block text-sm font-medium text-foreground">
              رمز الصنف (SKU)
            </label>
            <input
              id="product-sku"
              type="text"
              dir="ltr"
              maxLength={64}
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              placeholder="ELC-001"
              className={cn(INPUT_CLASS, 'text-right tabular-nums')}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="product-barcode" className="block text-sm font-medium text-foreground">
              الباركود
            </label>
            <input
              id="product-barcode"
              type="text"
              dir="ltr"
              maxLength={64}
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              placeholder="6221234567890"
              className={cn(INPUT_CLASS, 'text-right tabular-nums')}
            />
          </div>
        </div>

        {/* Pricing & Minor Unit */}
        <div className="rounded-xl border border-border bg-card p-4 space-y-4">
          <h4 className="text-sm font-bold text-foreground">الوحدة الأساسية والتسعير</h4>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="product-minor-unit"
                className="block text-sm font-medium text-foreground"
              >
                الوحدة الصغرى <span className="text-destructive">*</span>
              </label>
              <input
                id="product-minor-unit"
                type="text"
                required
                maxLength={40}
                list="catalog-units-datalist"
                value={minorUnitLabel}
                onChange={(e) => setMinorUnitLabel(e.target.value)}
                placeholder="قطعة / متر / علبة"
                className={INPUT_CLASS}
              />
              <datalist id="catalog-units-datalist">
                {units.map((u) => (
                  <option key={u.id} value={u.name} />
                ))}
              </datalist>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="product-minor-price"
                className="block text-sm font-medium text-foreground"
              >
                سعر البيع ({currencyLabel}) <span className="text-destructive">*</span>
              </label>
              <input
                id="product-minor-price"
                type="text"
                inputMode="decimal"
                dir="ltr"
                required
                value={minorSellPriceText}
                onChange={(e) => setMinorSellPriceText(e.target.value)}
                placeholder="0.00"
                className={cn(INPUT_CLASS, 'text-right tabular-nums')}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="product-cost" className="block text-sm font-medium text-foreground">
                سعر التكلفة للوحدة الصغرى ({currencyLabel})
              </label>
              <input
                id="product-cost"
                type="text"
                inputMode="decimal"
                dir="ltr"
                value={unitCostText}
                onChange={(e) => setUnitCostText(e.target.value)}
                placeholder="0.00"
                className={cn(INPUT_CLASS, 'text-right tabular-nums')}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="product-low-stock"
                className="block text-sm font-medium text-foreground"
              >
                حد التنبيه للنواقص (بالوحدة الصغرى)
              </label>
              <input
                id="product-low-stock"
                type="text"
                inputMode="numeric"
                dir="ltr"
                value={lowStockThresholdText}
                onChange={(e) => setLowStockThresholdText(e.target.value)}
                placeholder="0"
                className={cn(INPUT_CLASS, 'text-right tabular-nums')}
              />
            </div>
          </div>
        </div>

        {/* Dual Unit Section */}
        <div className="rounded-xl border border-border bg-muted/30 p-4 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="space-y-0.5">
              <label
                htmlFor="dual-unit-toggle"
                className="cursor-pointer text-sm font-bold text-foreground"
              >
                تفعيل وحدة كبرى
              </label>
              <p className="text-xs text-muted-foreground">
                للبيع والشراء بالوحدة الكبرى (مثل كرتونة أو لفة) مع تحويل تلقائي إلى الوحدة الصغرى.
              </p>
            </div>
            <input
              id="dual-unit-toggle"
              type="checkbox"
              checked={dualUnitEnabled}
              onChange={(e) => setDualUnitEnabled(e.target.checked)}
              className="h-5 w-5 cursor-pointer accent-primary"
            />
          </div>

          {dualUnitEnabled ? (
            <div className="space-y-3 border-t border-border/70 pt-3">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="product-major-unit"
                    className="block text-xs font-medium text-foreground"
                  >
                    اسم الوحدة الكبرى <span className="text-destructive">*</span>
                  </label>
                  <input
                    id="product-major-unit"
                    type="text"
                    maxLength={40}
                    list="catalog-units-datalist"
                    value={majorUnitLabel}
                    onChange={(e) => setMajorUnitLabel(e.target.value)}
                    placeholder="كرتونة / دستة"
                    className={INPUT_CLASS}
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="product-major-factor"
                    className="block text-xs font-medium text-foreground"
                  >
                    المعامل (عدد {minorUnitLabel || 'الصغرى'}) <span className="text-destructive">*</span>
                  </label>
                  <input
                    id="product-major-factor"
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    value={majorFactorText}
                    onChange={(e) => setMajorFactorText(e.target.value)}
                    placeholder="12"
                    className={cn(INPUT_CLASS, 'text-right tabular-nums')}
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="product-major-price"
                    className="block text-xs font-medium text-foreground"
                  >
                    سعر بيع الوحدة الكبرى ({currencyLabel})
                  </label>
                  <input
                    id="product-major-price"
                    type="text"
                    inputMode="decimal"
                    dir="ltr"
                    value={majorSellPriceText}
                    onChange={(e) => setMajorSellPriceText(e.target.value)}
                    placeholder="اختياري"
                    className={cn(INPUT_CLASS, 'text-right tabular-nums')}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-muted-foreground">
                  مثال: 1 {majorUnitLabel || 'وحدة كبرى'} ={' '}
                  <span className="tabular-nums font-bold text-foreground" dir="ltr">
                    {majorFactorText || '—'}
                  </span>{' '}
                  {minorUnitLabel || 'وحدة صغرى'}
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleAutoCalculateMajorPrice}
                >
                  <Calculator className="h-3.5 w-3.5" />
                  حساب تلقائي (الصغرى × المعامل)
                </Button>
              </div>
            </div>
          ) : null}
        </div>

        {/* Notes & Status */}
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="product-notes" className="block text-sm font-medium text-foreground">
              ملاحظات الصنف
            </label>
            <textarea
              id="product-notes"
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="مواصفات إضافية أو مكان الرف..."
              className={TEXTAREA_CLASS}
            />
          </div>

          {isEditing ? (
            <div className="flex items-center justify-between rounded-lg border border-border bg-card px-4 py-3">
              <div>
                <label
                  htmlFor="product-is-active"
                  className="cursor-pointer text-sm font-bold text-foreground"
                >
                  حالة الصنف (نشط)
                </label>
                <p className="text-xs text-muted-foreground">
                  تعطيل الصنف يخفيه من شاشات البيع والمشتريات الجديدة مع الحفاظ على السجلات التاريخية.
                </p>
              </div>
              <input
                id="product-is-active"
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-5 w-5 cursor-pointer accent-primary"
              />
            </div>
          ) : null}
        </div>

        {formError ? (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{formError}</span>
          </div>
        ) : null}
      </form>
    </Modal>
  );
}

interface CategoriesUnitsModalProps {
  open: boolean;
  onClose: () => void;
  categories: CategoryResponse[];
  units: UnitResponse[];
  getToken: () => Promise<string | null>;
}

function CategoriesUnitsModal({
  open,
  onClose,
  categories,
  units,
  getToken,
}: CategoriesUnitsModalProps) {
  const queryClient = useQueryClient();
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newUnitName, setNewUnitName] = useState('');
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editingCatName, setEditingCatName] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setEditingCatId(null);
      setEditingCatName('');
      setModalError(null);
    }
  }, [open]);

  const addCategoryMutation = useMutation({
    mutationFn: async (name: string) => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return createCategory(token, { name, sortOrder: categories.length });
    },
    onSuccess: async () => {
      setNewCategoryName('');
      setModalError(null);
      await queryClient.invalidateQueries({ queryKey: ['catalog', 'categories'] });
    },
    onError: (err) => {
      setModalError(err instanceof Error ? err.message : 'تعذر إضافة الفئة');
    },
  });

  const editCategoryMutation = useMutation({
    mutationFn: async (args: { id: string; name?: string; isActive?: boolean }) => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return updateCategory(token, args.id, {
        name: args.name,
        isActive: args.isActive,
      });
    },
    onSuccess: async () => {
      setEditingCatId(null);
      setEditingCatName('');
      setModalError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['catalog', 'categories'] }),
        queryClient.invalidateQueries({ queryKey: ['catalog', 'products'] }),
      ]);
    },
    onError: (err) => {
      setModalError(err instanceof Error ? err.message : 'تعذر تحديث الفئة');
    },
  });

  const addUnitMutation = useMutation({
    mutationFn: async (name: string) => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return createUnit(token, { name });
    },
    onSuccess: async () => {
      setNewUnitName('');
      setModalError(null);
      await queryClient.invalidateQueries({ queryKey: ['catalog', 'units'] });
    },
    onError: (err) => {
      setModalError(err instanceof Error ? err.message : 'تعذر إضافة الوحدة');
    },
  });

  function handleAddCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = newCategoryName.trim();
    if (!trimmed) {
      setModalError('أدخل اسم الفئة أولاً.');
      return;
    }
    addCategoryMutation.mutate(trimmed);
  }

  function handleSaveRename(catId: string) {
    const trimmed = editingCatName.trim();
    if (!trimmed) {
      setModalError('اسم الفئة لا يمكن أن يكون فارغاً.');
      return;
    }
    editCategoryMutation.mutate({ id: catId, name: trimmed });
  }

  function handleAddUnit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = newUnitName.trim();
    if (!trimmed) {
      setModalError('أدخل اسم الوحدة أولاً.');
      return;
    }
    addUnitMutation.mutate(trimmed);
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="إدارة الفئات والوحدات"
      description="تنظيم تصنيفات الأصناف ووحدات القياس المعتمدة في المتجر."
      maxWidth="2xl"
      footer={
        <Button type="button" variant="outline" onClick={onClose}>
          إغلاق
        </Button>
      }
    >
      <div className="space-y-6">
        {modalError ? (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{modalError}</span>
          </div>
        ) : null}

        {/* Categories */}
        <section className="space-y-3 rounded-xl border border-border bg-card p-4">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-foreground">فئات الأصناف</h4>
            <Badge variant="secondary" className="tabular-nums">
              {categories.length}
            </Badge>
          </div>

          <form onSubmit={handleAddCategory} className="flex gap-2">
            <input
              type="text"
              maxLength={80}
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              placeholder="اسم الفئة الجديدة (مثال: مستلزمات إضاءة)"
              className={INPUT_CLASS}
            />
            <Button type="submit" disabled={addCategoryMutation.isPending} className="shrink-0">
              {addCategoryMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              إضافة فئة
            </Button>
          </form>

          {categories.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground">
              لا توجد فئات مسجلة حتى الآن.
            </p>
          ) : (
            <div className="divide-y divide-border rounded-lg border border-border">
              {categories.map((cat) => {
                const isEditingRow = editingCatId === cat.id;

                return (
                  <div
                    key={cat.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                  >
                    {isEditingRow ? (
                      <div className="flex flex-1 items-center gap-2">
                        <input
                          type="text"
                          maxLength={80}
                          value={editingCatName}
                          onChange={(e) => setEditingCatName(e.target.value)}
                          className={cn(INPUT_CLASS, 'h-8')}
                        />
                        <Button
                          type="button"
                          size="sm"
                          disabled={editCategoryMutation.isPending}
                          onClick={() => handleSaveRename(cat.id)}
                        >
                          <Check className="h-3.5 w-3.5" />
                          حفظ
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setEditingCatId(null);
                            setEditingCatName('');
                          }}
                        >
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              'text-sm font-medium',
                              cat.isActive ? 'text-foreground' : 'text-muted-foreground line-through',
                            )}
                          >
                            {cat.name}
                          </span>
                          <Badge variant={cat.isActive ? 'success' : 'secondary'}>
                            {cat.isActive ? 'نشطة' : 'معطلة'}
                          </Badge>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setEditingCatId(cat.id);
                              setEditingCatName(cat.name);
                            }}
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            إعادة تسمية
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={editCategoryMutation.isPending}
                            onClick={() =>
                              editCategoryMutation.mutate({
                                id: cat.id,
                                isActive: !cat.isActive,
                              })
                            }
                          >
                            <Power className="h-3.5 w-3.5" />
                            {cat.isActive ? 'تعطيل' : 'تفعيل'}
                          </Button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Units */}
        <section className="space-y-3 rounded-xl border border-border bg-card p-4">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-foreground">وحدات القياس</h4>
            <Badge variant="secondary" className="tabular-nums">
              {units.length}
            </Badge>
          </div>

          <form onSubmit={handleAddUnit} className="flex gap-2">
            <input
              type="text"
              maxLength={40}
              value={newUnitName}
              onChange={(e) => setNewUnitName(e.target.value)}
              placeholder="اسم الوحدة الجديدة (مثال: شرنك / بالة)"
              className={INPUT_CLASS}
            />
            <Button type="submit" disabled={addUnitMutation.isPending} className="shrink-0">
              {addUnitMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              إضافة وحدة
            </Button>
          </form>

          {units.length === 0 ? (
            <p className="py-3 text-center text-xs text-muted-foreground">
              لا توجد وحدات مسجلة حتى الآن.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2 pt-1">
              {units.map((unit) => (
                <Badge key={unit.id} variant="outline" className="px-3 py-1 text-xs">
                  {unit.name}
                </Badge>
              ))}
            </div>
          )}
        </section>
      </div>
    </Modal>
  );
}

interface OpeningRowDraft {
  checked: boolean;
  qtyText: string;
  costText: string;
}

interface OpeningStockModalProps {
  open: boolean;
  onClose: () => void;
  orgId: string | null;
  isSignedIn: boolean;
  currencyLabel: string;
  getToken: () => Promise<string | null>;
  onSubmitted: (updatedCount: number) => void;
}

function OpeningStockModal({
  open,
  onClose,
  orgId,
  isSignedIn,
  currencyLabel,
  getToken,
  onSubmitted,
}: OpeningStockModalProps) {
  const queryClient = useQueryClient();
  const [idempotencyKey, setIdempotencyKey] = useState(() => createIdempotencyKey());
  const [drafts, setDrafts] = useState<Record<string, OpeningRowDraft>>({});
  const [modalFilter, setModalFilter] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);

  const activeProductsQuery = useQuery({
    queryKey: ['catalog-opening-stock-products', orgId],
    queryFn: async () => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return fetchProducts(token, { includeInactive: false });
    },
    enabled: Boolean(open && isSignedIn && orgId),
  });

  // Reset per modal open so each attempt gets a fresh stable idempotency key.
  useEffect(() => {
    if (open) {
      setIdempotencyKey(createIdempotencyKey());
      setSubmitError(null);
      setModalFilter('');
      setDrafts({});
    }
  }, [open]);

  // Seed row drafts as products arrive without clobbering user-edited rows.
  useEffect(() => {
    if (!open || !activeProductsQuery.data) return;
    setDrafts((prev) => {
      const next = { ...prev };
      for (const product of activeProductsQuery.data) {
        if (!next[product.id]) {
          next[product.id] = {
            checked: false,
            qtyText: '0',
            costText: moneyInput(product.unitCost ?? 0),
          };
        }
      }
      return next;
    });
  }, [open, activeProductsQuery.data]);

  const mutation = useMutation({
    mutationFn: async (items: OpeningStockItemInput[]) => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return submitOpeningStock(token, { items }, idempotencyKey);
    },
    onSuccess: async (result) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['catalog', 'products'] }),
        queryClient.invalidateQueries({ queryKey: ['tenant-context'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] }),
        queryClient.invalidateQueries({ queryKey: ['reports-overview'] }),
      ]);
      onSubmitted(result.updatedCount);
      onClose();
    },
    onError: (err) => {
      setSubmitError(err instanceof Error ? err.message : 'تعذر اعتماد الأرصدة الافتتاحية');
    },
  });

  const activeProducts = activeProductsQuery.data ?? [];

  const filteredProducts = useMemo(() => {
    const q = modalFilter.trim().toLowerCase();
    if (!q) return activeProducts;
    return activeProducts.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.company.toLowerCase().includes(q) ||
        (p.barcode ?? '').toLowerCase().includes(q) ||
        (p.sku ?? '').toLowerCase().includes(q),
    );
  }, [activeProducts, modalFilter]);

  const selectedCount = useMemo(() => {
    return activeProducts.filter((p) => drafts[p.id]?.checked).length;
  }, [activeProducts, drafts]);

  function updateRow(productId: string, patch: Partial<OpeningRowDraft>) {
    setDrafts((prev) => {
      const current = prev[productId] ?? { checked: false, qtyText: '0', costText: '0.00' };
      return {
        ...prev,
        [productId]: { ...current, ...patch },
      };
    });
  }

  function handleSelectAll(checked: boolean) {
    setDrafts((prev) => {
      const next = { ...prev };
      for (const product of activeProducts) {
        const current = next[product.id] ?? {
          checked: false,
          qtyText: '0',
          costText: moneyInput(product.unitCost ?? 0),
        };
        next[product.id] = { ...current, checked };
      }
      return next;
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);

    const items: OpeningStockItemInput[] = [];

    for (const product of activeProducts) {
      const row = drafts[product.id];
      if (!row || !row.checked) continue;

      const parsedQty = parseWholeQty(row.qtyText, { min: 0 });
      if (parsedQty === null) {
        setSubmitError(`الكمية الافتتاحية للصنف "${product.name}" يجب أن تكون عدداً صحيحاً (0 فأكثر).`);
        return;
      }

      const parsedCost = parseMoney(row.costText);
      if (parsedCost === null) {
        setSubmitError(`سعر التكلفة للصنف "${product.name}" غير صالح.`);
        return;
      }

      items.push({
        productId: product.id,
        baseQty: parsedQty,
        unitCost: parsedCost,
      });
    }

    if (items.length === 0) {
      setSubmitError('حدد صنفاً واحداً على الأقل لإدخال واعتماد رصيده الافتتاحي.');
      return;
    }

    mutation.mutate(items);
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="الرصيد الافتتاحي للمخزون"
      description="إدخال الكميات الافتتاحية وتكلفة الوحدة الصغرى للأصناف عند بدء استخدام النظام."
      maxWidth="4xl"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground tabular-nums">
            الأصناف المحددة للاعتماد: <strong className="text-foreground">{selectedCount}</strong>
          </span>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
              إلغاء
            </Button>
            <Button
              type="submit"
              form="opening-stock-form"
              disabled={mutation.isPending || activeProducts.length === 0}
            >
              {mutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  جاري الاعتماد...
                </>
              ) : (
                'اعتماد الأرصدة الافتتاحية'
              )}
            </Button>
          </div>
        </div>
      }
    >
      <form id="opening-stock-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div className="space-y-1">
            <p className="font-bold">تنبيه هام: إجراء لمرة واحدة فقط</p>
            <p className="text-xs leading-relaxed text-amber-900 sm:text-sm">
              يمكن اعتماد الرصيد الافتتاحي للمخزون <strong>مرة واحدة فقط</strong> لكل متجر، وبعد
              الاعتماد يُقفل هذا الخيار نهائياً ولا يمكن تعديل الأرصدة الافتتاحية من هذه الشاشة.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={modalFilter}
              onChange={(e) => setModalFilter(e.target.value)}
              placeholder="تصفية الأصناف بالاسم أو الباركود..."
              className={cn(INPUT_CLASS, 'pr-9')}
            />
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleSelectAll(true)}
            >
              تحديد الكل
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => handleSelectAll(false)}
            >
              إلغاء التحديد
            </Button>
          </div>
        </div>

        {activeProductsQuery.isLoading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            جاري تحميل الأصناف النشطة...
          </div>
        ) : activeProductsQuery.isError ? (
          <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {activeProductsQuery.error instanceof Error
              ? activeProductsQuery.error.message
              : 'تعذر تحميل الأصناف'}
          </div>
        ) : activeProducts.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            أضف صنفاً نشطاً واحداً على الأقل أولاً قبل اعتماد الأرصدة الافتتاحية.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-right text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs font-bold text-muted-foreground">
                <tr>
                  <th className="w-10 px-3 py-3 text-center">تضمين</th>
                  <th className="px-3 py-3">الصنف</th>
                  <th className="px-3 py-3">الكمية الافتتاحية (بالوحدة الصغرى)</th>
                  <th className="px-3 py-3">التكلفة للوحدة ({currencyLabel})</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-card">
                {filteredProducts.map((product) => {
                  const row = drafts[product.id] ?? {
                    checked: false,
                    qtyText: '0',
                    costText: moneyInput(product.unitCost ?? 0),
                  };
                  const parsedPreviewQty = parseWholeQty(row.qtyText, { min: 0 });

                  return (
                    <tr
                      key={product.id}
                      className={cn(
                        'transition-colors',
                        row.checked ? 'bg-accent/30' : 'hover:bg-muted/20',
                      )}
                    >
                      <td className="px-3 py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={row.checked}
                          onChange={(e) => updateRow(product.id, { checked: e.target.checked })}
                          aria-label={`تضمين ${product.name}`}
                          className="h-4 w-4 cursor-pointer accent-primary"
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="font-bold text-foreground">{product.name}</p>
                        <p className="text-xs text-muted-foreground">
                          الوحدة الصغرى: {product.minorUnitLabel}
                          {product.majorUnitLabel && product.majorFactor
                            ? ` • ${product.majorUnitLabel} = ${product.majorFactor} ${product.minorUnitLabel}`
                            : ''}
                        </p>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              inputMode="numeric"
                              dir="ltr"
                              value={row.qtyText}
                              onChange={(e) => {
                                const val = e.target.value;
                                const parsed = parseWholeQty(val, { min: 0 });
                                updateRow(product.id, {
                                  qtyText: val,
                                  checked: parsed !== null && parsed > 0 ? true : row.checked,
                                });
                              }}
                              className={cn(INPUT_CLASS, 'h-9 w-28 text-right tabular-nums')}
                            />
                            <span className="text-xs text-muted-foreground">
                              {product.minorUnitLabel}
                            </span>
                          </div>
                          {parsedPreviewQty !== null &&
                          parsedPreviewQty > 0 &&
                          product.majorUnitLabel &&
                          product.majorFactor ? (
                            <p className="text-[11px] text-primary tabular-nums">
                              يعادل:{' '}
                              {formatStockDisplay({
                                stockQty: parsedPreviewQty,
                                minorUnitLabel: product.minorUnitLabel,
                                majorUnitLabel: product.majorUnitLabel,
                                majorFactor: product.majorFactor,
                              })}
                            </p>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <input
                          type="text"
                          inputMode="decimal"
                          dir="ltr"
                          value={row.costText}
                          onChange={(e) => updateRow(product.id, { costText: e.target.value })}
                          className={cn(INPUT_CLASS, 'h-9 w-32 text-right tabular-nums')}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {submitError ? (
          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{submitError}</span>
          </div>
        ) : null}
      </form>
    </Modal>
  );
}

export function ProductsPage() {
  const { clerkConfigured, isSignedIn, orgId, getToken, tenantContext, isLoadingContext, can } =
    useTenantSession();

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [includeInactive, setIncludeInactive] = useState(false);

  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductResponse | null>(null);
  const [catUnitsModalOpen, setCatUnitsModalOpen] = useState(false);
  const [openingModalOpen, setOpeningModalOpen] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const queryEnabled = Boolean(isSignedIn && orgId && tenantContext && can('catalog:read'));

  const productsQuery = useQuery({
    queryKey: ['catalog', 'products', orgId, search, categoryId, lowStockOnly, includeInactive],
    queryFn: async () => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return fetchProducts(token, {
        search: search || undefined,
        categoryId: categoryId || undefined,
        lowStockOnly,
        includeInactive,
      });
    },
    enabled: queryEnabled,
  });

  const categoriesQuery = useQuery({
    queryKey: ['catalog', 'categories', orgId],
    queryFn: async () => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return fetchCategories(token);
    },
    enabled: queryEnabled,
  });

  const unitsQuery = useQuery({
    queryKey: ['catalog', 'units', orgId],
    queryFn: async () => {
      const token = await getToken();
      if (!token) throw new Error('تعذر الحصول على رمز المصادقة');
      return fetchUnits(token);
    },
    enabled: queryEnabled,
  });

  if (!clerkConfigured || !isSignedIn || !orgId) {
    return (
      <div className="space-y-4">
        <SessionGateBanner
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
          جاري تحميل بيانات المتجر والصلاحيات...
        </CardContent>
      </Card>
    );
  }

  if (tenantContext && !can('catalog:read')) {
    return (
      <Card className="border-red-200 bg-red-50/70">
        <CardContent className="flex items-start gap-3 p-6 text-sm text-red-900">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
          <div className="space-y-1">
            <p className="font-bold">لا توجد صلاحية لعرض المنتجات</p>
            <p className="text-xs text-red-800 sm:text-sm">
              حسابك الحالي لا يملك صلاحية استعراض كتالوج المنتجات. تواصل مع مالك المتجر لتعديل
              الصلاحيات.
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  const canManageCatalog = can('catalog:manage');
  const canManageSettings = can('settings:manage');
  const showOpeningStockButton =
    canManageCatalog && canManageSettings && !tenantContext?.settings.openingStockDone;

  const currencyLabel = tenantContext?.settings.currencyLabel ?? 'ج.م';
  const products = productsQuery.data ?? [];
  const categories = categoriesQuery.data ?? [];
  const activeCategories = categories.filter((c) => c.isActive);
  const units = unitsQuery.data ?? [];
  const lowStockCount = products.filter((p) => p.isLowStock).length;

  function openAddModal() {
    setEditingProduct(null);
    setProductModalOpen(true);
  }

  function openEditModal(product: ProductResponse) {
    setEditingProduct(product);
    setProductModalOpen(true);
  }

  return (
    <div className="space-y-5">
      {/* Header & Primary Actions */}
      <section className="rounded-xl border border-border bg-card p-5 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">سجل الأصناف والمخزون</Badge>
              <Badge variant="outline" className="tabular-nums">
                {products.length} صنف
              </Badge>
              {lowStockCount > 0 ? (
                <Badge variant="warning" className="tabular-nums">
                  <AlertTriangle className="h-3 w-3" />
                  {lowStockCount} نواقص
                </Badge>
              ) : null}
            </div>
            <h2 className="text-xl font-bold text-foreground sm:text-2xl">
              إدارة المنتجات والوحدات
            </h2>
            <p className="text-xs text-muted-foreground sm:text-sm">
              متابعة الأرصدة الحالية، تسعير الوحدات الصغرى والكبرى، وحدود التنبيه للنواقص.
            </p>
          </div>

          {canManageCatalog ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" onClick={openAddModal}>
                <Plus className="h-4 w-4" />
                + إضافة صنف
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCatUnitsModalOpen(true)}
              >
                <FolderTree className="h-4 w-4" />
                الفئات والوحدات
              </Button>
              {showOpeningStockButton ? (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setOpeningModalOpen(true)}
                >
                  <Boxes className="h-4 w-4" />
                  الرصيد الافتتاحي للمخزون
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      </section>

      {feedbackMessage ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
            <span>{feedbackMessage}</span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setFeedbackMessage(null)}
            aria-label="إخفاء التنبيه"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      ) : null}

      {/* Search & Filters */}
      <Card>
        <CardContent className="space-y-4 p-4 sm:p-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="ابحث باسم الصنف، الباركود، رمز SKU، أو الشركة..."
                className={cn(INPUT_CLASS, 'pr-9 pl-9')}
              />
              {searchInput ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setSearch('');
                  }}
                  aria-label="مسح البحث"
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={lowStockOnly}
                onClick={() => setLowStockOnly((v) => !v)}
                className={cn(
                  'inline-flex h-10 items-center gap-2 rounded-md border px-3 text-xs font-medium transition-colors sm:text-sm',
                  lowStockOnly
                    ? 'border-amber-300 bg-amber-50 text-amber-900'
                    : 'border-input bg-card text-muted-foreground hover:bg-muted/40 hover:text-foreground',
                )}
              >
                <AlertTriangle className="h-4 w-4" />
                نواقص المخزون فقط
              </button>

              <button
                type="button"
                aria-pressed={includeInactive}
                onClick={() => setIncludeInactive((v) => !v)}
                className={cn(
                  'inline-flex h-10 items-center gap-2 rounded-md border px-3 text-xs font-medium transition-colors sm:text-sm',
                  includeInactive
                    ? 'border-primary bg-primary/10 text-primary'
                    : 'border-input bg-card text-muted-foreground hover:bg-muted/40 hover:text-foreground',
                )}
              >
                عرض المعطل
              </button>
            </div>
          </div>

          {/* Category Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCategoryId('')}
              aria-pressed={categoryId === ''}
              className={cn(
                'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                categoryId === ''
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-muted/40 text-muted-foreground hover:bg-secondary hover:text-foreground',
              )}
            >
              الكل
            </button>
            {activeCategories.map((cat) => {
              const selected = categoryId === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryId(selected ? '' : cat.id)}
                  aria-pressed={selected}
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                    selected
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-muted/40 text-muted-foreground hover:bg-secondary hover:text-foreground',
                  )}
                >
                  {cat.name}
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Products Ledger Table */}
      <Card className="overflow-hidden">
        {productsQuery.isLoading ? (
          <CardContent className="flex items-center justify-center gap-2 py-14 text-sm text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
            جاري تحميل الأصناف...
          </CardContent>
        ) : productsQuery.isError ? (
          <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <p className="text-sm font-medium text-destructive">
              {productsQuery.error instanceof Error
                ? productsQuery.error.message
                : 'تعذر تحميل قائمة المنتجات'}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => productsQuery.refetch()}
            >
              <RefreshCw className="h-4 w-4" />
              إعادة المحاولة
            </Button>
          </CardContent>
        ) : products.length === 0 ? (
          <CardContent className="flex flex-col items-center justify-center gap-3 py-14 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <Package className="h-6 w-6" />
            </span>
            <div className="space-y-1">
              <p className="text-sm font-bold text-foreground">
                {search || categoryId || lowStockOnly || includeInactive
                  ? 'لا توجد أصناف مطابقة لمعايير البحث'
                  : 'لم تتم إضافة أي أصناف بعد'}
              </p>
              <p className="text-xs text-muted-foreground">
                {search || categoryId || lowStockOnly
                  ? 'جرّب تغيير كلمات البحث أو إزالة الفلاتر الحالية.'
                  : canManageCatalog
                    ? 'ابدأ بإضافة أول صنف لتجهيز نقطة البيع والمشتريات.'
                    : 'ستظهر الأصناف هنا بمجرد إضافتها من قبل مدير المتجر.'}
              </p>
            </div>
            {canManageCatalog && !search && !categoryId && !lowStockOnly ? (
              <Button type="button" size="sm" onClick={openAddModal}>
                <Plus className="h-4 w-4" />
                + إضافة صنف
              </Button>
            ) : null}
          </CardContent>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs font-bold text-muted-foreground">
                <tr>
                  <th className="px-4 py-3.5">الصنف</th>
                  <th className="px-4 py-3.5">الفئة</th>
                  <th className="px-4 py-3.5">الرصيد الحالي</th>
                  <th className="px-4 py-3.5">سعر البيع</th>
                  {canManageCatalog ? <th className="px-4 py-3.5">التكلفة</th> : null}
                  <th className="px-4 py-3.5">الحالة</th>
                  {canManageCatalog ? <th className="px-4 py-3.5 text-left">إجراءات</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-card">
                {products.map((product) => {
                  const stockText = formatStockDisplay({
                    stockQty: product.stockQty,
                    minorUnitLabel: product.minorUnitLabel,
                    majorUnitLabel: product.majorUnitLabel,
                    majorFactor: product.majorFactor,
                  });

                  return (
                    <tr
                      key={product.id}
                      className={cn(
                        'transition-colors hover:bg-muted/25',
                        !product.isActive && 'opacity-70',
                      )}
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          {product.imageUrl ? (
                            <img
                              src={product.imageUrl}
                              alt={product.name}
                              className="h-10 w-10 shrink-0 rounded-lg border border-border object-cover"
                            />
                          ) : (
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/40 text-muted-foreground">
                              <Package className="h-5 w-5" />
                            </span>
                          )}
                          <div className="min-w-0 space-y-0.5">
                            <p className="font-bold text-foreground">{product.name}</p>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                              {product.company ? <span>{product.company}</span> : null}
                              {product.barcode ? (
                                <span className="inline-flex items-center gap-1">
                                  <span>باركود:</span>
                                  <span dir="ltr" className="font-mono tabular-nums">
                                    {product.barcode}
                                  </span>
                                </span>
                              ) : null}
                              {product.sku ? (
                                <span className="inline-flex items-center gap-1">
                                  <span>SKU:</span>
                                  <span dir="ltr" className="font-mono tabular-nums">
                                    {product.sku}
                                  </span>
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3 text-muted-foreground">
                        {product.categoryName ?? 'بدون فئة'}
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-foreground tabular-nums">
                            {stockText}
                          </span>
                          {product.isLowStock ? (
                            <Badge variant="warning" className="tabular-nums">
                              <AlertTriangle className="h-3 w-3" />
                              نواقص
                            </Badge>
                          ) : null}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1.5">
                            <span
                              dir="ltr"
                              className="font-bold text-foreground tabular-nums"
                            >
                              {formatMoney(product.minorSellPrice, currencyLabel)}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              / {product.minorUnitLabel}
                            </span>
                          </div>
                          {product.majorUnitLabel && product.majorSellPrice !== null ? (
                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                              <span dir="ltr" className="tabular-nums">
                                {formatMoney(product.majorSellPrice, currencyLabel)}
                              </span>
                              <span>/ {product.majorUnitLabel}</span>
                            </div>
                          ) : null}
                        </div>
                      </td>

                      {canManageCatalog ? (
                        <td className="px-4 py-3">
                          {product.unitCost !== null ? (
                            <span dir="ltr" className="font-medium text-foreground tabular-nums">
                              {formatMoney(product.unitCost, currencyLabel)}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                      ) : null}

                      <td className="px-4 py-3">
                        <Badge variant={product.isActive ? 'success' : 'secondary'}>
                          {product.isActive ? 'نشط' : 'معطل'}
                        </Badge>
                      </td>

                      {canManageCatalog ? (
                        <td className="px-4 py-3 text-left">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => openEditModal(product)}
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            تعديل
                          </Button>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Modals */}
      <ProductFormModal
        open={productModalOpen}
        onClose={() => setProductModalOpen(false)}
        editingProduct={editingProduct}
        categories={categories}
        units={units}
        currencyLabel={currencyLabel}
        getToken={getToken}
        onSaved={(msg) => setFeedbackMessage(msg)}
      />

      <CategoriesUnitsModal
        open={catUnitsModalOpen}
        onClose={() => setCatUnitsModalOpen(false)}
        categories={categories}
        units={units}
        getToken={getToken}
      />

      <OpeningStockModal
        open={openingModalOpen}
        onClose={() => setOpeningModalOpen(false)}
        orgId={orgId}
        isSignedIn={isSignedIn}
        currencyLabel={currencyLabel}
        getToken={getToken}
        onSubmitted={(count) =>
          setFeedbackMessage(
            `تم اعتماد الأرصدة الافتتاحية لعدد ${count} صنف بنجاح وتم إغلاق خيار الرصيد الافتتاحي.`,
          )
        }
      />
    </div>
  );
}
