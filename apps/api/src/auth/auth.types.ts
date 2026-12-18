import type { Request } from 'express';
import type {
  PlanStatus,
  PlanTier,
  PosPermission,
  UserRole,
} from '@shelf-sync/shared';

export interface AuthContext {
  userId: string;
  clerkOrgId: string | null;
  role: UserRole;
  permissions: Set<PosPermission>;
}

export interface TenantRequestContext {
  id: string;
  clerkOrgId: string;
  planTier: PlanTier;
  planStatus: PlanStatus;
}

export type AuthenticatedRequest = Request & {
  auth?: AuthContext;
  tenant?: TenantRequestContext;
};
