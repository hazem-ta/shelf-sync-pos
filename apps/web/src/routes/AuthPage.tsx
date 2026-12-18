import { SignIn } from '@clerk/clerk-react';
import { Link } from '@tanstack/react-router';
import { ArrowRight, KeyRound, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { isClerkConfigured } from '@/lib/clerk';

export function AuthPage() {
  if (isClerkConfigured) {
    return (
      <div className="flex min-h-[calc(100vh-8rem)] items-center justify-center py-6">
        <div className="w-full max-w-md space-y-4">
          <div className="text-center space-y-1">
            <Badge variant="secondary">Shelf Sync POS</Badge>
            <h2 className="text-xl font-bold text-foreground">تسجيل الدخول إلى متجرك</h2>
            <p className="text-sm text-muted-foreground">
              أدخل بيانات حسابك للوصول إلى نقطة البيع وإدارة المخزون والفواتير.
            </p>
          </div>
          <div className="flex justify-center">
            <SignIn routing="path" path="/sign-in" forceRedirectUrl="/" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-[calc(100vh-8rem)] items-center justify-center py-6">
      <Card className="w-full max-w-lg">
        <CardHeader className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Badge variant="warning">وضع المعاينة المحلية</Badge>
            <KeyRound className="h-5 w-5 text-primary" />
          </div>
          <CardTitle className="text-xl">إعداد المصادقة عبر Clerk</CardTitle>
          <CardDescription>
            لم يتم تفعيل مفتاح النشر الخاص بـ Clerk في بيئة التطوير الحالية بعد.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="rounded-lg border border-border bg-muted/40 p-4 text-sm space-y-2">
            <p className="font-medium text-foreground flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary shrink-0" />
              خطوات التفعيل السريعة:
            </p>
            <ol className="list-decimal list-inside space-y-1.5 text-muted-foreground text-xs sm:text-sm">
              <li>
                أنشئ ملف <code className="rounded bg-secondary px-1.5 py-0.5 text-foreground" dir="ltr">.env.local</code> داخل مجلد{' '}
                <code className="rounded bg-secondary px-1.5 py-0.5 text-foreground" dir="ltr">apps/web</code>.
              </li>
              <li>أضف مفتاح النشر من لوحة تحكم Clerk بالشكل التالي:</li>
            </ol>
            <pre
              dir="ltr"
              className="mt-2 overflow-x-auto rounded-md border border-border bg-card p-3 text-xs text-foreground"
            >
              VITE_CLERK_PUBLISHABLE_KEY=pk_test_...
            </pre>
            <p className="text-xs text-muted-foreground">
              بعد حفظ الملف أعد تشغيل خادم التطوير لتظهر شاشة تسجيل الدخول وتبديل المتاجر تلقائياً.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <Link to="/" className={buttonVariants({ variant: 'default' })}>
              <ArrowRight className="h-4 w-4" />
              العودة إلى الرئيسية
            </Link>
            <Link to="/onboarding" className={buttonVariants({ variant: 'outline' })}>
              معاينة معالج إعداد المتجر
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
