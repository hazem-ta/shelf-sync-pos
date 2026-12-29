import {
  Show,
  UserButton,
  useAuth,
} from '@clerk/react';
import {
  resolvePermissions,
  type PosPermission,
  type TenantContextResponse,
} from '@shelf-sync/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, Outlet, useRouterState } from '@tanstack/react-router';
import {
  BarChart3,
  Building2,
  Clock,
  LayoutDashboard,
  LogIn,
  Menu,
  Package,
  Receipt,
  Settings,
  ShoppingCart,
  Sparkles,
  Store,
  Truck,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { fetchHealth, fetchTenantContext } from '@/lib/api';
import { isClerkConfigured } from '@/lib/clerk';
import { TenantSessionProvider } from '@/lib/tenant-session';
import { cn } from '@/lib/utils';
import { LandingPage } from '@/routes/LandingPage';

export type NavPath =
  | '/'
  | '/pos'
  | '/sales'
  | '/purchases'
  | '/products'
  | '/customers'
  | '/suppliers'
  | '/safes'
  | '/shifts'
  | '/reports'
  | '/settings';

interface NavItem {
  to: NavPath;
  label: string;
  icon: LucideIcon;
  requiredPermission?: PosPermission;
}

export const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'الرئيسية', icon: LayoutDashboard },
  { to: '/pos', label: 'نقطة البيع', icon: ShoppingCart, requiredPermission: 'pos:sell' },
  { to: '/sales', label: 'فواتير البيع', icon: Receipt, requiredPermission: 'pos:sell' },
  { to: '/purchases', label: 'المشتريات', icon: Truck, requiredPermission: 'purchases:manage' },
  { to: '/products', label: 'المنتجات', icon: Package, requiredPermission: 'catalog:read' },
  { to: '/customers', label: 'العملاء', icon: Users, requiredPermission: 'parties:read' },
  { to: '/suppliers', label: 'الموردين', icon: Building2, requiredPermission: 'parties:manage' },
  { to: '/safes', label: 'الخزن والمصاريف', icon: Wallet, requiredPermission: 'safes:expenses' },
  { to: '/shifts', label: 'الورديات', icon: Clock, requiredPermission: 'pos:sell' },
  { to: '/reports', label: 'التقارير', icon: BarChart3, requiredPermission: 'reports:operational' },
  { to: '/settings', label: 'الإعدادات', icon: Settings, requiredPermission: 'settings:manage' },
];

const EXTRA_ROUTE_TITLES: Record<string, string> = {
  '/onboarding': 'إعداد المتجر',
  '/sign-in': 'تسجيل الدخول',
};

function ClerkHeaderAuth() {
  return (
    <div className="flex items-center gap-2">
      <Show when="signed-in">
        <UserButton />
      </Show>
      <Show when="signed-out">
        <Link to="/sign-in" className={buttonVariants({ size: 'sm', variant: 'outline' })}>
          <LogIn className="h-4 w-4" />
          تسجيل الدخول
        </Link>
      </Show>
    </div>
  );
}

interface AppShellViewProps {
  tenantContext?: TenantContextResponse;
  showClerkAuth: boolean;
  isSignedIn: boolean;
  orgId: string | null;
  getToken: () => Promise<string | null>;
  isLoadingContext: boolean;
  contextError?: string | null;
  onRetryContext?: () => void;
}

function AppShellView({
  tenantContext,
  showClerkAuth,
  isSignedIn,
  orgId,
  getToken,
  isLoadingContext,
  contextError,
  onRetryContext,
}: AppShellViewProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  const healthQuery = useQuery({
    queryKey: ['health'],
    queryFn: fetchHealth,
    refetchInterval: 60000,
    retry: 1,
  });

  const effectivePermissions = tenantContext
    ? resolvePermissions(tenantContext.user.role, tenantContext.user.permissions)
    : null;

  const visibleNavItems = effectivePermissions
    ? NAV_ITEMS.filter(
        (item) => !item.requiredPermission || effectivePermissions.has(item.requiredPermission),
      )
    : showClerkAuth
      ? NAV_ITEMS.filter((item) => !item.requiredPermission)
      : NAV_ITEMS;

  const canAccessOnboarding =
    !showClerkAuth || Boolean(effectivePermissions?.has('settings:manage'));

  const isHealthy = healthQuery.isSuccess && healthQuery.data?.status === 'ok';
  const currentTitle =
    NAV_ITEMS.find((item) => item.to === pathname)?.label ??
    EXTRA_ROUTE_TITLES[pathname] ??
    'الرئيسية';

  const needsOnboarding = tenantContext ? !tenantContext.tenant.onboardingCompleted : false;

  return (
    <TenantSessionProvider
      clerkConfigured={showClerkAuth}
      isSignedIn={isSignedIn}
      orgId={orgId}
      getToken={getToken}
      tenantContext={tenantContext}
      isLoadingContext={isLoadingContext}
    >
      <div className="min-h-screen bg-background text-foreground flex">
        {mobileMenuOpen ? (
          <div
            className="no-print fixed inset-0 z-40 bg-foreground/30 backdrop-blur-sm lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
        ) : null}

        <aside
          className={cn(
            'no-print fixed inset-y-0 right-0 z-50 w-64 shrink-0 border-l border-border bg-card flex flex-col transition-transform duration-200 lg:static lg:translate-x-0',
            mobileMenuOpen ? 'translate-x-0' : 'translate-x-full',
          )}
        >
          <div className="flex h-16 items-center justify-between border-b border-border px-4">
            <Link
              to="/"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-2.5 font-bold text-foreground"
            >
              {tenantContext?.settings.logoUrl ? (
                <img
                  src={tenantContext.settings.logoUrl}
                  alt={tenantContext.settings.shopName || 'شعار المتجر'}
                  className="h-9 w-9 rounded-lg border border-border object-cover"
                />
              ) : (
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                  <Store className="h-5 w-5" />
                </span>
              )}
              <span className="leading-tight">
                <span className="block text-base">
                  {tenantContext?.settings.shopName || 'Shelf Sync'}
                </span>
                <span className="block text-xs font-normal text-muted-foreground">
                  نظام نقاط البيع السحابي
                </span>
              </span>
            </Link>

          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="إغلاق القائمة"
          >
            <X className="h-5 w-5" />
          </Button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1" aria-label="التنقل الرئيسي">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.to;

            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileMenuOpen(false)}
                className={cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-border p-3 space-y-3">
          {canAccessOnboarding ? (
            <Link
              to="/onboarding"
              onClick={() => setMobileMenuOpen(false)}
              className={cn(
                'flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors',
                pathname === '/onboarding'
                  ? 'border-primary bg-primary text-primary-foreground'
                  : needsOnboarding
                    ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                    : 'border-border bg-muted/40 text-foreground hover:bg-secondary',
              )}
            >
              <span className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 shrink-0" />
                <span>إعداد المتجر</span>
              </span>
              {needsOnboarding ? (
                <Badge variant="warning" className="px-1.5 py-0 text-[10px]">
                  مطلوب
                </Badge>
              ) : null}
            </Link>
          ) : null}

          <div className="px-1 text-xs text-muted-foreground">
            <p className="font-medium text-foreground">بيئة متعددة المستأجرين</p>
            <p className="mt-0.5">حسابات القروش الصحيحة و RLS</p>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border bg-card/95 px-4 backdrop-blur lg:px-6">
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="icon"
              className="lg:hidden"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="فتح القائمة"
            >
              <Menu className="h-5 w-5" />
            </Button>
            <div>
              <h1 className="text-base font-bold text-foreground sm:text-lg">{currentTitle}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {showClerkAuth ? <ClerkHeaderAuth /> : null}

            {healthQuery.isLoading ? (
              <Badge variant="warning">جاري فحص الخادم...</Badge>
            ) : isHealthy ? (
              <Badge variant="success">
                <span className="h-2 w-2 rounded-full bg-emerald-600" />
                الخادم متصل
              </Badge>
            ) : (
              <Badge variant="destructive">
                <span className="h-2 w-2 rounded-full bg-red-600" />
                الخادم غير متصل
              </Badge>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 print:p-0">
          <div className="mx-auto max-w-6xl print:max-w-none">
            {contextError ? (
              <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                <span>تعذر تحميل بيانات المتجر: {contextError}</span>
                {onRetryContext ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={onRetryContext}
                  >
                    إعادة المحاولة
                  </Button>
                ) : null}
              </div>
            ) : null}
            <Outlet />
          </div>
        </main>
      </div>
    </div>
    </TenantSessionProvider>
  );
}

function ClerkAwareAppShell() {
  const { isLoaded, isSignedIn, orgId, userId, getToken } = useAuth();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const resolveToken = useCallback(async () => (await getToken()) ?? null, [getToken]);
  const activeTenantKey = orgId ?? (userId ? `personal:${userId}` : null);

  const isPublicLanding =
    pathname === '/welcome' || (pathname === '/' && isLoaded && !isSignedIn);

  const tenantQuery = useQuery({
    queryKey: ['tenant-context', activeTenantKey],
    queryFn: async () => {
      const token = await resolveToken();
      if (!token) {
        throw new Error('لم يتم العثور على رمز الجلسة');
      }
      return fetchTenantContext(token);
    },
    enabled: Boolean(isSignedIn && activeTenantKey && !isPublicLanding),
    retry: 1,
  });

  if (pathname === '/welcome') {
    return <LandingPage />;
  }

  if (pathname === '/') {
    if (!isLoaded) {
      return (
        <div
          dir="rtl"
          className="flex min-h-screen items-center justify-center bg-[#FAF9F6] text-sm text-muted-foreground"
        >
          جاري التحميل...
        </div>
      );
    }
    if (!isSignedIn) {
      return <LandingPage />;
    }
  }

  return (
    <AppShellView
      tenantContext={tenantQuery.data}
      showClerkAuth
      isSignedIn={Boolean(isSignedIn)}
      orgId={activeTenantKey}
      getToken={resolveToken}
      isLoadingContext={tenantQuery.isLoading}
      contextError={
        tenantQuery.isError
          ? tenantQuery.error instanceof Error
            ? tenantQuery.error.message
            : 'خطأ غير معروف'
          : null
      }
      onRetryContext={() => void tenantQuery.refetch()}
    />
  );
}

const NOOP_GET_TOKEN = async () => null;

export function AppShell() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  if (pathname === '/welcome') {
    return <LandingPage />;
  }

  if (isClerkConfigured) {
    return <ClerkAwareAppShell />;
  }

  return (
    <AppShellView
      showClerkAuth={false}
      isSignedIn={false}
      orgId={null}
      getToken={NOOP_GET_TOKEN}
      isLoadingContext={false}
    />
  );
}
