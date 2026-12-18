import { type ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  type PosPermission,
  resolvePermissions,
  type UserRole,
} from '@shelf-sync/shared';
import { describe, expect, it } from 'vitest';
import type { AuthenticatedRequest } from './auth.types';
import { PERMISSIONS_KEY } from './permissions.decorator';
import { PermissionsGuard } from './permissions.guard';

function createContextForRole(
  role: UserRole | null,
  requiredPermissions?: PosPermission[],
): { guard: PermissionsGuard; context: ExecutionContext } {
  const reflector = new Reflector();
  const handler = () => undefined;
  const controller = class TestController {};

  if (requiredPermissions) {
    Reflect.defineMetadata(PERMISSIONS_KEY, requiredPermissions, handler);
  }

  const request: AuthenticatedRequest = (
    role
      ? {
          auth: {
            userId: `user_${role}`,
            clerkOrgId: 'org_test',
            role,
            permissions: resolvePermissions(role),
          },
        }
      : {}
  ) as AuthenticatedRequest;

  const context = {
    getHandler: () => handler,
    getClass: () => controller,
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;

  return { guard: new PermissionsGuard(reflector), context };
}

describe('PermissionsGuard', () => {
  it('allows access when no permissions metadata is set', () => {
    const { guard, context } = createContextForRole('cashier');
    expect(guard.canActivate(context)).toBe(true);
  });

  it('denies access when auth context is missing on a protected route', () => {
    const { guard, context } = createContextForRole(null, ['pos:sell']);
    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });

  it('allows owner to access settings, profit reports, and safe management', () => {
    const { guard, context } = createContextForRole('owner', [
      'settings:manage',
      'reports:profit',
      'safes:manage',
    ]);
    expect(guard.canActivate(context)).toBe(true);
  });

  it('allows manager to access operational permissions but denies owner-only permissions', () => {
    const allowed = createContextForRole('manager', [
      'pos:sell',
      'catalog:manage',
      'purchases:manage',
      'returns:manage',
      'safes:expenses',
      'reports:operational',
    ]);
    expect(allowed.guard.canActivate(allowed.context)).toBe(true);

    for (const ownerOnly of [
      'settings:manage',
      'reports:profit',
      'safes:manage',
    ] as const) {
      const denied = createContextForRole('manager', [ownerOnly]);
      expect(() => denied.guard.canActivate(denied.context)).toThrow(
        ForbiddenException,
      );
    }
  });

  it('allows cashier only pos:sell, catalog:read, and parties:read', () => {
    const allowed = createContextForRole('cashier', [
      'pos:sell',
      'catalog:read',
      'parties:read',
    ]);
    expect(allowed.guard.canActivate(allowed.context)).toBe(true);

    for (const forbidden of [
      'catalog:manage',
      'purchases:manage',
      'returns:manage',
      'parties:manage',
      'safes:expenses',
      'safes:manage',
      'reports:operational',
      'reports:profit',
      'settings:manage',
    ] as const) {
      const denied = createContextForRole('cashier', [forbidden]);
      expect(() => denied.guard.canActivate(denied.context)).toThrow(
        ForbiddenException,
      );
    }
  });
});
