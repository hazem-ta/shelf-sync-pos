import { createRootRoute, createRoute, createRouter } from '@tanstack/react-router';
import { AppShell } from '@/components/layout/AppShell';
import { AuthPage } from '@/routes/AuthPage';
import { DashboardPage } from '@/routes/DashboardPage';
import { ModulePlaceholderPage } from '@/routes/ModulePlaceholderPage';
import { OnboardingPage } from '@/routes/OnboardingPage';

const rootRoute = createRootRoute({
  component: AppShell,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: DashboardPage,
});

const posRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/pos',
  component: () => (
    <ModulePlaceholderPage
      title="نقطة البيع"
      description="شاشة البيع السريع وإصدار الفواتير الفورية وتقسيم الدفع بين الكاش والمحافظ."
    />
  ),
});

const salesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sales',
  component: () => (
    <ModulePlaceholderPage
      title="فواتير البيع"
      description="استعراض فواتير البيع، المرتجعات، والطباعة مع حفظ اللقطات التاريخية للأسعار."
    />
  ),
});

const purchasesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/purchases',
  component: () => (
    <ModulePlaceholderPage
      title="المشتريات"
      description="فواتير التوريد من الموردين وتحديث آخر تكلفة شراء والمرتجعات."
    />
  ),
});

const productsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/products',
  component: () => (
    <ModulePlaceholderPage
      title="المنتجات"
      description="إدارة الأصناف والوحدات الصغرى والكبرى وحدود تنبيه نقص المخزون."
    />
  ),
});

const customersRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/customers',
  component: () => (
    <ModulePlaceholderPage
      title="العملاء"
      description="سجلات العملاء وكشوف الحساب والتحصيلات الآجلة."
    />
  ),
});

const suppliersRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/suppliers',
  component: () => (
    <ModulePlaceholderPage
      title="الموردين"
      description="سجلات الموردين وكشوف الحساب وسداد المستحقات."
    />
  ),
});

const safesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/safes',
  component: () => (
    <ModulePlaceholderPage
      title="الخزن والمصاريف"
      description="متابعة أرصدة الخزن، التحويلات، المصاريف التشغيلية، وحركات المالك."
    />
  ),
});

const shiftsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/shifts',
  component: () => (
    <ModulePlaceholderPage
      title="الورديات"
      description="فتح وإغلاق ورديات الكاشير ومطابقة العهدة النقدية."
    />
  ),
});

const reportsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/reports',
  component: () => (
    <ModulePlaceholderPage
      title="التقارير"
      description="تقارير مجمل الربح وصافي الربح والأرصدة وتنبيهات النواقص."
    />
  ),
});

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings',
  component: () => (
    <ModulePlaceholderPage
      title="الإعدادات"
      description="إعدادات المتجر، الوحدات، والفواتير."
    />
  ),
});

const signInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sign-in',
  component: AuthPage,
});

const onboardingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/onboarding',
  component: OnboardingPage,
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  posRoute,
  salesRoute,
  purchasesRoute,
  productsRoute,
  customersRoute,
  suppliersRoute,
  safesRoute,
  shiftsRoute,
  reportsRoute,
  settingsRoute,
  signInRoute,
  onboardingRoute,
]);

export const router = createRouter({ routeTree });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
