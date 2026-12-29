import { Link } from '@tanstack/react-router';
import {
  Barcode,
  Boxes,
  Check,
  Printer,
  ShieldCheck,
  Store,
  Users,
  Wallet,
} from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const RECEIPT_ITEMS = [
  {
    name: 'زيت عباد الشمس 1 لتر',
    qty: '2 كرتونة',
    unitPrice: '840.00',
    total: '1,680.00',
  },
  {
    name: 'سكر أبيض 1 كجم',
    qty: '5 قطعة',
    unitPrice: '38.00',
    total: '190.00',
  },
  {
    name: 'شاي ناعم 250 جم',
    qty: '3 علبة',
    unitPrice: '65.00',
    total: '195.00',
  },
];

const CAPABILITIES = [
  {
    icon: Barcode,
    title: 'نقطة بيع سريعة بالكيبورد والباركود',
    description:
      'أضف الأصناف بقارئ الباركود أو البحث الفوري، علّق السلات مؤقتاً، وأصدر الفاتورة بضغطة واحدة مع دعم الدفع النقدي والآجل والجزئي.',
  },
  {
    icon: Boxes,
    title: 'مخزون ذري بوحدتين (صغرى وكبرى)',
    description:
      'بِع بالقطعة أو الكرتونة من نفس رصيد المخزون تلقائياً. كل فاتورة تخصم الكمية ذرياً داخل قاعدة البيانات وتمنع أي بيع بالسالب.',
  },
  {
    icon: Users,
    title: 'كشوف حساب العملاء والموردين',
    description:
      'تابع الآجل والتحصيلات والسدادات لكل عميل ومورد بكشف حساب تفصيلي مرتب زمنياً، مع حفظ تاريخي ثابت لأسعار كل فاتورة.',
  },
  {
    icon: Wallet,
    title: 'خزن متعددة وورديات كاشير',
    description:
      'افصل بين الكاش والمحفظة والبطاقات، وسجّل المصروفات والورديات مع تقرير إغلاق يومي (Z-Report) يكشف أي عجز أو زيادة فوراً.',
  },
];

const ACCOUNTING_RULES = [
  {
    title: 'حسابات قروش صحيحة بدون كسور',
    detail:
      'كل سعر وخصم وإجمالي يُحفظ كعدد صحيح بالقروش (BIGINT) داخل PostgreSQL — صفر أخطاء تقريب في الفواتير أو التقارير.',
  },
  {
    title: 'أرصدة مشتقة تمنع الأرقام السالبة',
    detail:
      'أرصدة الخزن والعملاء والموردين لا تُعدّل يدوياً، بل تُشتق دائماً من الفواتير والسندات المؤكدة مع أقفال تزامن آمنة.',
  },
  {
    title: 'مطابقة مخزون كاملة بنسبة 100%',
    detail:
      'خمس معادلات محاسبية تتحقق تلقائياً من توازن الافتتاحي والمشتريات والمبيعات والمرتجعات مع الرصيد الفعلي بصفر فروقات.',
  },
];

const WORKFLOW_STEPS = [
  {
    step: '1',
    title: 'سجّل حسابك',
    description:
      'ادخل بالبريد الإلكتروني أو حساب Google ليجهّز النظام متجرك السحابي المستقل تلقائياً في ثوانٍ.',
  },
  {
    step: '2',
    title: 'اختر نشاط متجرك',
    description:
      'حدد قالب نشاطك (بقالة، أدوات كهربائية، جملة، أو تجارة عامة) لتجهيز الوحدات والتصنيفات والضريبة وتنسيق الفاتورة.',
  },
  {
    step: '3',
    title: 'ابدأ البيع واطبع فواتيرك',
    description:
      'أضف أصنافك، افتح وردية الكاشير، وابدأ إصدار فواتير حرارية 80mm أو A4 ومتابعة الأرباح لحظة بلحظة.',
  },
];

export function LandingPage() {
  return (
    <div dir="rtl" className="min-h-screen bg-[#FAF9F6] text-[#121A24]">
      <header className="sticky top-0 z-30 border-b border-[#E5E2DA] bg-[#FAF9F6]/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 lg:px-8">
          <a href="#top" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0F5C4A] text-white">
              <Store className="h-5 w-5" />
            </span>
            <span className="text-lg font-bold tracking-tight text-[#121A24]">
              Shelf Sync
            </span>
          </a>

          <nav
            className="hidden items-center gap-7 text-sm font-medium text-[#4A5563] md:flex"
            aria-label="أقسام الصفحة"
          >
            <a href="#features" className="transition-colors hover:text-[#121A24]">
              المميزات
            </a>
            <a href="#accounting" className="transition-colors hover:text-[#121A24]">
              المحاسبة
            </a>
            <a href="#how-it-works" className="transition-colors hover:text-[#121A24]">
              كيف يعمل
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link
              to="/sign-in"
              className={cn(
                buttonVariants({ variant: 'outline', size: 'sm' }),
                'border-[#D5D1C7] bg-white text-[#121A24] hover:bg-[#F2EFE8]',
              )}
            >
              تسجيل الدخول
            </Link>
            <Link
              to="/sign-in"
              className={cn(
                buttonVariants({ size: 'sm' }),
                'bg-[#0F5C4A] text-white hover:bg-[#0B4A3B]',
              )}
            >
              ابدأ مجاناً
            </Link>
          </div>
        </div>
      </header>

      <main id="top">
        <section className="mx-auto max-w-6xl px-5 pb-16 pt-12 lg:px-8 lg:pb-24 lg:pt-16">
          <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-10">
            <div className="space-y-6 lg:col-span-6">
              <h1 className="max-w-xl text-4xl font-bold leading-[1.22] text-[#121A24] sm:text-5xl">
                أدِر مبيعاتك ومخزونك وخزنتك من شاشة واحدة
              </h1>

              <p className="max-w-lg text-base leading-relaxed text-[#4A5563] sm:text-lg">
                نظام نقاط بيع سحابي عربي صُمم للعمل اليومي السريع: بيع بالباركود،
                وحدتين للصنف الواحد (قطعة أو كرتونة)، متابعة آجل العملاء، وطباعة
                فواتير 80mm وA4 بدقة محاسبية كاملة.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  to="/sign-in"
                  className={cn(
                    buttonVariants({ size: 'lg' }),
                    'h-12 rounded-lg bg-[#0F5C4A] px-7 text-base font-bold text-white hover:bg-[#0B4A3B]',
                  )}
                >
                  ابدأ متجرك مجاناً
                </Link>
                <a
                  href="#features"
                  className={cn(
                    buttonVariants({ variant: 'outline', size: 'lg' }),
                    'h-12 rounded-lg border-[#D5D1C7] bg-white px-6 text-base font-medium text-[#121A24] hover:bg-[#F2EFE8]',
                  )}
                >
                  استكشف المميزات
                </a>
              </div>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5 border-t border-[#E5E2DA] pt-5 text-sm text-[#4A5563]">
                <span className="inline-flex items-center gap-2">
                  <Printer className="h-4 w-4 text-[#0F5C4A]" />
                  طباعة 80mm وA4
                </span>
                <span className="inline-flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[#0F5C4A]" />
                  دقة قروش بدون كسور
                </span>
                <span className="inline-flex items-center gap-2">
                  <Store className="h-4 w-4 text-[#0F5C4A]" />
                  متجر سحابي خاص لكل مستخدم
                </span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="overflow-hidden rounded-xl border border-[#E5E2DA] bg-white shadow-[0_18px_50px_-24px_rgba(18,26,36,0.28)]">
                <div className="flex items-center justify-between gap-3 border-b border-[#E5E2DA] bg-[#F5F3EE] px-5 py-3.5">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#0F5C4A] text-white">
                      <Store className="h-4 w-4" />
                    </span>
                    <span className="text-sm font-bold text-[#121A24]">
                      نقطة البيع — فاتورة #1048
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#BBDCD3] bg-[#E8F4F0] px-2.5 py-0.5 text-xs font-bold text-[#0F5C4A]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#0F5C4A]" />
                    وردية نشطة
                  </span>
                </div>

                <div className="space-y-4 p-5">
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-[#E5E2DA] bg-[#FAF9F6] px-3.5 py-2.5 text-sm">
                    <span className="inline-flex items-center gap-2 text-[#4A5563]">
                      <Barcode className="h-4 w-4 text-[#0F5C4A]" />
                      تمت قراءة الباركود
                    </span>
                    <span dir="ltr" className="font-bold tracking-wide text-[#121A24] tabular-nums">
                      6221000458219
                    </span>
                  </div>

                  <div className="overflow-hidden rounded-lg border border-[#E5E2DA]">
                    <table className="w-full text-right text-sm">
                      <thead className="border-b border-[#E5E2DA] bg-[#F5F3EE] text-xs font-bold text-[#4A5563]">
                        <tr>
                          <th className="px-3.5 py-2.5">الصنف</th>
                          <th className="px-3 py-2.5">الكمية</th>
                          <th className="px-3 py-2.5">السعر</th>
                          <th className="px-3.5 py-2.5 text-left">الإجمالي</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#ECE9E2]">
                        {RECEIPT_ITEMS.map((item) => (
                          <tr key={item.name} className="bg-white">
                            <td className="px-3.5 py-3 font-medium text-[#121A24]">
                              {item.name}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3 text-[#4A5563]">
                              {item.qty}
                            </td>
                            <td
                              dir="ltr"
                              className="whitespace-nowrap px-3 py-3 text-right text-[#4A5563] tabular-nums"
                            >
                              {item.unitPrice}
                            </td>
                            <td
                              dir="ltr"
                              className="whitespace-nowrap px-3.5 py-3 text-left font-bold text-[#121A24] tabular-nums"
                            >
                              {item.total} ج.م
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="grid grid-cols-3 divide-x divide-x-reverse divide-[#E5E2DA] rounded-lg border border-[#E5E2DA] bg-[#FAF9F6]">
                    <div className="p-3">
                      <p className="text-xs text-[#4A5563]">الإجمالي</p>
                      <p dir="ltr" className="mt-1 text-right text-base font-bold text-[#121A24] tabular-nums">
                        2,065.00 ج.م
                      </p>
                    </div>
                    <div className="p-3">
                      <p className="text-xs text-[#4A5563]">مدفوع كاش</p>
                      <p dir="ltr" className="mt-1 text-right text-base font-bold text-[#0F5C4A] tabular-nums">
                        1,500.00 ج.م
                      </p>
                    </div>
                    <div className="p-3">
                      <p className="text-xs text-[#4A5563]">آجل على العميل</p>
                      <p dir="ltr" className="mt-1 text-right text-base font-bold text-[#9A5B13] tabular-nums">
                        565.00 ج.م
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E2DA] pt-3.5 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-bold text-[#0F5C4A]">
                      <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#0F5C4A] text-white">
                        <Check className="h-3 w-3" />
                      </span>
                      تم الحفظ والطباعة 80mm
                    </span>
                    <span className="text-[#4A5563]">
                      تم خصم المخزون وتحديث كشف حساب العميل تلقائياً
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section
          id="features"
          className="border-t border-[#E5E2DA] bg-white py-16 lg:py-20"
        >
          <div className="mx-auto max-w-6xl px-5 lg:px-8">
            <div className="max-w-xl space-y-2 pb-10">
              <h2 className="text-2xl font-bold text-[#121A24] sm:text-3xl">
                كل ما يحتاجه محلك لإدارة يومك بدون تعقيد
              </h2>
              <p className="text-sm leading-relaxed text-[#4A5563] sm:text-base">
                أدوات واضحة وسريعة مصممة للبقالة ومحلات الجملة والتجزئة والأدوات
                الكهربائية.
              </p>
            </div>

            <div className="grid border-r border-t border-[#E5E2DA] md:grid-cols-2">
              {CAPABILITIES.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="space-y-3 border-b border-l border-[#E5E2DA] p-7 lg:p-8"
                  >
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#BBDCD3] bg-[#E8F4F0] text-[#0F5C4A]">
                      <Icon className="h-5 w-5" />
                    </span>
                    <h3 className="text-lg font-bold text-[#121A24]">
                      {item.title}
                    </h3>
                    <p className="max-w-md text-sm leading-relaxed text-[#4A5563]">
                      {item.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section id="accounting" className="border-t border-[#E5E2DA] bg-[#FAF9F6] py-16 lg:py-20">
          <div className="mx-auto max-w-6xl px-5 lg:px-8">
            <div className="max-w-xl space-y-2 pb-8">
              <h2 className="text-2xl font-bold text-[#121A24] sm:text-3xl">
                أرقام يعتمد عليها في نهاية اليوم
              </h2>
              <p className="text-sm leading-relaxed text-[#4A5563] sm:text-base">
                بنية محاسبية صارمة تمنع فروقات الكسور والأرصدة المتضاربة من الأساس.
              </p>
            </div>

            <div className="grid divide-y divide-[#E5E2DA] rounded-xl border border-[#E5E2DA] bg-white md:grid-cols-3 md:divide-x md:divide-y-0 md:divide-x-reverse">
              {ACCOUNTING_RULES.map((rule) => (
                <div key={rule.title} className="space-y-2 p-6 lg:p-7">
                  <h3 className="text-base font-bold text-[#121A24]">
                    {rule.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-[#4A5563]">
                    {rule.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section
          id="how-it-works"
          className="border-t border-[#E5E2DA] bg-white py-16 lg:py-20"
        >
          <div className="mx-auto max-w-6xl px-5 lg:px-8">
            <div className="max-w-xl space-y-2 pb-10">
              <h2 className="text-2xl font-bold text-[#121A24] sm:text-3xl">
                ابدأ خلال دقيقتين فقط
              </h2>
              <p className="text-sm leading-relaxed text-[#4A5563] sm:text-base">
                ثلاث خطوات بسيطة وتصبح جاهزاً لإصدار أول فاتورة من متجرك.
              </p>
            </div>

            <div className="grid gap-8 md:grid-cols-3">
              {WORKFLOW_STEPS.map((item) => (
                <div key={item.step} className="space-y-3 border-t-2 border-[#0F5C4A] pt-5">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#0F5C4A] text-sm font-bold text-white tabular-nums">
                    {item.step}
                  </span>
                  <h3 className="text-lg font-bold text-[#121A24]">
                    {item.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-[#4A5563]">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-16 lg:px-8">
          <div className="flex flex-col items-start justify-between gap-6 rounded-xl bg-[#0F5C4A] px-7 py-10 text-white sm:flex-row sm:items-center lg:px-12 lg:py-12">
            <div className="max-w-xl space-y-2">
              <h2 className="text-2xl font-bold sm:text-3xl">
                جاهز تنظم مبيعات متجرك اليوم؟
              </h2>
              <p className="text-sm leading-relaxed text-white/85 sm:text-base">
                أنشئ حسابك مجاناً واحصل على متجر سحابي خاص بك بكامل أدوات البيع
                والمخزون والتقارير.
              </p>
            </div>
            <Link
              to="/sign-in"
              className={cn(
                buttonVariants({ size: 'lg' }),
                'h-12 shrink-0 rounded-lg bg-white px-7 text-base font-bold text-[#0F5C4A] hover:bg-[#F2EFE8]',
              )}
            >
              أنشئ حسابك الآن
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#E5E2DA] bg-[#FAF9F6] py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-5 text-sm text-[#4A5563] sm:flex-row lg:px-8">
          <div className="flex items-center gap-2 font-bold text-[#121A24]">
            <Store className="h-4 w-4 text-[#0F5C4A]" />
            <span>Shelf Sync</span>
          </div>
          <p>Shelf Sync — نظام نقاط البيع وإدارة المحلات السحابي</p>
        </div>
      </footer>
    </div>
  );
}
