import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Link,
} from '@tanstack/react-router';
import { AppShell } from '@/components/layout/AppShell';
import { buttonVariants } from '@/components/ui/button';

function NotFoundView() {
  return (
    <div className="mx-auto my-16 max-w-md space-y-4 rounded-xl border border-border bg-card p-6 text-center shadow-sm">
      <h2 className="text-xl font-bold text-foreground">الصفحة غير موجودة</h2>
      <p className="text-sm text-muted-foreground">
        تأكد من صحة الرابط أو ارجع إلى الصفحة الرئيسية للنظام.
      </p>
      <Link to="/" className={buttonVariants({ variant: 'default' })}>
        العودة إلى الرئيسية
      </Link>
    </div>
  );
}

function RoutePendingView() {
  return (
    <div className="flex items-center justify-center py-16 text-sm text-muted-foreground">
      جاري تحميل الصفحة...
    </div>
  );
}

const rootRoute = createRootRoute({
  component: AppShell,
  notFoundComponent: NotFoundView,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: lazyRouteComponent(() => import('@/routes/DashboardPage'), 'DashboardPage'),
});

const posRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/pos',
  component: lazyRouteComponent(() => import('@/routes/PosPage'), 'PosPage'),
});

const salesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sales',
  component: lazyRouteComponent(() => import('@/routes/SalesPage'), 'SalesPage'),
});

const purchasesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/purchases',
  component: lazyRouteComponent(() => import('@/routes/PurchasesPage'), 'PurchasesPage'),
});

const productsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/products',
  component: lazyRouteComponent(() => import('@/routes/ProductsPage'), 'ProductsPage'),
});

const customersRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/customers',
  component: lazyRouteComponent(() => import('@/routes/CustomersPage'), 'CustomersPage'),
});

const suppliersRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/suppliers',
  component: lazyRouteComponent(() => import('@/routes/SuppliersPage'), 'SuppliersPage'),
});

const safesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/safes',
  component: lazyRouteComponent(() => import('@/routes/SafesPage'), 'SafesPage'),
});

const shiftsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/shifts',
  component: lazyRouteComponent(() => import('@/routes/ShiftsPage'), 'ShiftsPage'),
});

const reportsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/reports',
  component: lazyRouteComponent(() => import('@/routes/ReportsPage'), 'ReportsPage'),
});

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings',
  component: lazyRouteComponent(() => import('@/routes/SettingsPage'), 'SettingsPage'),
});

const welcomeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/welcome',
  component: lazyRouteComponent(() => import('@/routes/LandingPage'), 'LandingPage'),
});

const signInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sign-in',
  component: lazyRouteComponent(() => import('@/routes/AuthPage'), 'AuthPage'),
});

const signInSplatRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sign-in/$',
  component: lazyRouteComponent(() => import('@/routes/AuthPage'), 'AuthPage'),
});

const onboardingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/onboarding',
  component: lazyRouteComponent(() => import('@/routes/OnboardingPage'), 'OnboardingPage'),
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  welcomeRoute,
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
  signInSplatRoute,
  onboardingRoute,
]);

export const router = createRouter({
  routeTree,
  defaultPendingComponent: RoutePendingView,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
