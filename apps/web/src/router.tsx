import { createRootRoute, createRoute, createRouter } from '@tanstack/react-router';
import { AppShell } from '@/components/layout/AppShell';
import { AuthPage } from '@/routes/AuthPage';
import { CustomersPage } from '@/routes/CustomersPage';
import { DashboardPage } from '@/routes/DashboardPage';
import { OnboardingPage } from '@/routes/OnboardingPage';
import { PosPage } from '@/routes/PosPage';
import { ProductsPage } from '@/routes/ProductsPage';
import { PurchasesPage } from '@/routes/PurchasesPage';
import { ReportsPage } from '@/routes/ReportsPage';
import { SafesPage } from '@/routes/SafesPage';
import { SalesPage } from '@/routes/SalesPage';
import { SettingsPage } from '@/routes/SettingsPage';
import { ShiftsPage } from '@/routes/ShiftsPage';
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
  component: PosPage,
});

const salesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sales',
  component: SalesPage,
});

const purchasesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/purchases',
  component: PurchasesPage,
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
  component: ShiftsPage,
});

const reportsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/reports',
  component: ReportsPage,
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
