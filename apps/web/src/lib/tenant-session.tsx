import {
  type PosPermission,
  resolvePermissions,
  type TenantContextResponse,
} from '@shelf-sync/shared';
import { createContext, type ReactNode, useContext, useMemo } from 'react';

export interface TenantSessionValue {
  clerkConfigured: boolean;
  isSignedIn: boolean;
  orgId: string | null;
  getToken: () => Promise<string | null>;
  tenantContext?: TenantContextResponse;
  isLoadingContext: boolean;
  permissions: Set<PosPermission> | null;
  can: (permission: PosPermission) => boolean;
}

const DEFAULT_SESSION: TenantSessionValue = {
  clerkConfigured: false,
  isSignedIn: false,
  orgId: null,
  getToken: async () => null,
  tenantContext: undefined,
  isLoadingContext: false,
  permissions: null,
  can: () => false,
};

const TenantSessionContext = createContext<TenantSessionValue>(DEFAULT_SESSION);

export interface TenantSessionProviderProps {
  clerkConfigured: boolean;
  isSignedIn: boolean;
  orgId: string | null;
  getToken: () => Promise<string | null>;
  tenantContext?: TenantContextResponse;
  isLoadingContext: boolean;
  children: ReactNode;
}

export function TenantSessionProvider({
  clerkConfigured,
  isSignedIn,
  orgId,
  getToken,
  tenantContext,
  isLoadingContext,
  children,
}: TenantSessionProviderProps) {
  const value = useMemo<TenantSessionValue>(() => {
    const permissions = tenantContext
      ? resolvePermissions(tenantContext.user.role, tenantContext.user.permissions)
      : null;

    return {
      clerkConfigured,
      isSignedIn,
      orgId,
      getToken,
      tenantContext,
      isLoadingContext,
      permissions,
      can: (permission: PosPermission) =>
        permissions ? permissions.has(permission) : false,
    };
  }, [clerkConfigured, isSignedIn, orgId, getToken, tenantContext, isLoadingContext]);

  return (
    <TenantSessionContext.Provider value={value}>
      {children}
    </TenantSessionContext.Provider>
  );
}

export function useTenantSession(): TenantSessionValue {
  return useContext(TenantSessionContext);
}
