import { createRootRoute, createRoute, createRouter } from '@tanstack/react-router';
import { AppShell } from '@/components/layout/AppShell';
import { AuthPage } from '@/routes/AuthPage';
import { CustomersPage } from '@/routes/CustomersPage';
import { DashboardPage } from '@/routes/DashboardPage';
import { ModulePlaceholderPage } from '@/routes/ModulePlaceholderPage';
import { OnboardingPage } from '@/routes/OnboardingPage';
import { ProductsPage } from '@/routes/ProductsPage';
import { SafesPage } from '@/routes/SafesPage';
import { SettingsPage } from '@/routes/SettingsPage';
import { SuppliersPage } from '@/routes/SuppliersPage';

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
  component: ProductsPage,
});

const customersRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/customers',
  component: CustomersPage,
});

const suppliersRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/suppliers',
  component: SuppliersPage,
});

const safesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/safes',
  component: SafesPage,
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
  component: SettingsPage,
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
