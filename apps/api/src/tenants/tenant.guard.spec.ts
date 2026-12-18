import { type ExecutionContext, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { TenantGuard } from './tenant.guard';
import type { TenantsService } from './tenants.service';

function makeContext(req: Partial<AuthenticatedRequest>): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => req,
    }),
  } as unknown as ExecutionContext;
}

describe('TenantGuard', () => {
  it('rejects requests without an active Clerk organization', async () => {
    const tenantsService = {
      resolveOrProvisionByClerkOrg: vi.fn(),
    } as unknown as TenantsService;

    const guard = new TenantGuard(tenantsService);
    const req: Partial<AuthenticatedRequest> = {
      auth: {
        userId: 'user_1',
        clerkOrgId: null,
        role: 'owner',
        permissions: new Set(),
      },
    };

    await expect(guard.canActivate(makeContext(req))).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('rejects suspended tenant subscriptions', async () => {
    const tenantsService = {
      resolveOrProvisionByClerkOrg: vi.fn().mockResolvedValue({
        id: '11111111-1111-4111-8111-111111111111',
        clerkOrgId: 'org_suspended',
        planTier: 'free',
        planStatus: 'suspended',
      }),
    } as unknown as TenantsService;

    const guard = new TenantGuard(tenantsService);
    const req: Partial<AuthenticatedRequest> = {
      auth: {
        userId: 'user_1',
        clerkOrgId: 'org_suspended',
        role: 'owner',
        permissions: new Set(),
      },
    };

    await expect(guard.canActivate(makeContext(req))).rejects.toThrow(
      'Tenant subscription is suspended',
    );
  });

  it('attaches resolved tenant context for active/trial organizations', async () => {
    const tenantsService = {
      resolveOrProvisionByClerkOrg: vi.fn().mockResolvedValue({
        id: '11111111-1111-4111-8111-111111111111',
        clerkOrgId: 'org_active',
        planTier: 'starter',
        planStatus: 'active',
      }),
    } as unknown as TenantsService;

    const guard = new TenantGuard(tenantsService);
    const req: Partial<AuthenticatedRequest> = {
      auth: {
        userId: 'user_1',
        clerkOrgId: 'org_active',
        role: 'owner',
        permissions: new Set(),
      },
    };

    await expect(guard.canActivate(makeContext(req))).resolves.toBe(true);
    expect(req.tenant).toEqual({
      id: '11111111-1111-4111-8111-111111111111',
      clerkOrgId: 'org_active',
      planTier: 'starter',
      planStatus: 'active',
    });
  });
});
