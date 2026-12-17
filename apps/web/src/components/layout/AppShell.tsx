import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, Outlet, useRouterState } from '@tanstack/react-router';
import {
  BarChart3,
  Building2,
  Clock,
  LayoutDashboard,
  Menu,
  Package,
  Receipt,
  Settings,
  ShoppingCart,
  Store,
  Truck,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { fetchHealth } from '@/lib/api';
import { cn } from '@/lib/utils';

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
}

export const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'الرئيسية', icon: LayoutDashboard },
  { to: '/pos', label: 'نقطة البيع', icon: ShoppingCart },
  { to: '/sales', label: 'فواتير البيع', icon: Receipt },
  { to: '/purchases', label: 'المشتريات', icon: Truck },
  { to: '/products', label: 'المنتجات', icon: Package },
  { to: '/customers', label: 'العملاء', icon: Users },
  { to: '/suppliers', label: 'الموردين', icon: Building2 },
  { to: '/safes', label: 'الخزن والمصاريف', icon: Wallet },
  { to: '/shifts', label: 'الورديات', icon: Clock },
  { to: '/reports', label: 'التقارير', icon: BarChart3 },
  { to: '/settings', label: 'الإعدادات', icon: Settings },
];

export function AppShell() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  const healthQuery = useQuery({
    queryKey: ['health'],
    queryFn: fetchHealth,
    refetchInterval: 30000,
    retry: 1,
  });

  const isHealthy = healthQuery.isSuccess && healthQuery.data?.status === 'ok';
  const currentTitle = NAV_ITEMS.find((item) => item.to === pathname)?.label ?? 'الرئيسية';

  return (
    <div className="min-h-screen bg-background text-foreground flex">
      {mobileMenuOpen ? (
        <div
          className="fixed inset-0 z-40 bg-foreground/30 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      ) : null}

      <aside
        className={cn(
          'fixed inset-y-0 right-0 z-50 w-64 shrink-0 border-l border-border bg-card flex flex-col transition-transform duration-200 lg:static lg:translate-x-0',
          mobileMenuOpen ? 'translate-x-0' : 'translate-x-full',
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-border px-4">
          <Link
            to="/"
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center gap-2.5 font-bold text-foreground"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Store className="h-5 w-5" />
            </span>
            <span className="leading-tight">
              <span className="block text-base">Shelf Sync</span>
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
          {NAV_ITEMS.map((item) => {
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

        <div className="border-t border-border p-4 text-xs text-muted-foreground">
          <p className="font-medium text-foreground">بيئة متعددة المستأجرين</p>
          <p className="mt-0.5">حسابات القروش الصحيحة و RLS</p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-border bg-card/95 px-4 backdrop-blur lg:px-6">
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

          <div className="flex items-center gap-2">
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

        <main className="flex-1 p-4 lg:p-6">
          <div className="mx-auto max-w-6xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
