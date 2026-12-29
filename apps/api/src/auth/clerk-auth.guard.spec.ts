import { type ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { ROLE_PERMISSIONS } from '@shelf-sync/shared';
import { describe, expect, it, vi } from 'vitest';
import type { AuthenticatedRequest } from './auth.types';
import {
  ClerkAuthGuard,
  type ClerkJwtPayload,
  type ClerkTokenVerifier,
} from './clerk-auth.guard';

function createHttpContext(
  authorization?: string,
): { context: ExecutionContext; request: AuthenticatedRequest } {
  const request = {
    headers: authorization ? { authorization } : {},
  } as AuthenticatedRequest;

  const context = {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;

  return { context, request };
}

describe('ClerkAuthGuard', () => {
  it('rejects requests with missing Authorization header', async () => {
    const verifier = vi.fn<ClerkTokenVerifier>();
    const guard = new ClerkAuthGuard(verifier, 'sk_test_secret');
    const { context } = createHttpContext();

    await expect(guard.canActivate(context)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(verifier).not.toHaveBeenCalled();
  });

  it('rejects requests with non-Bearer Authorization header', async () => {
    const verifier = vi.fn<ClerkTokenVerifier>();
    const guard = new ClerkAuthGuard(verifier, 'sk_test_secret');
    const { context } = createHttpContext('Basic dXNlcjpwYXNz');

    await expect(guard.canActivate(context)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(verifier).not.toHaveBeenCalled();
  });

  it('rejects requests when CLERK_SECRET_KEY is not configured', async () => {
    const verifier = vi.fn<ClerkTokenVerifier>();
    const originalSecret = process.env.CLERK_SECRET_KEY;
    delete process.env.CLERK_SECRET_KEY;

    try {
      const guard = new ClerkAuthGuard(verifier, undefined);
      const { context } = createHttpContext('Bearer valid-looking-token');

      await expect(guard.canActivate(context)).rejects.toThrow(
        UnauthorizedException,
      );
      expect(verifier).not.toHaveBeenCalled();
    } finally {
      if (originalSecret !== undefined) {
        process.env.CLERK_SECRET_KEY = originalSecret;
      }
    }
  });

  it('rejects requests when token verification throws', async () => {
    const verifier = vi
      .fn<ClerkTokenVerifier>()
      .mockRejectedValue(new Error('JWT expired'));
    const guard = new ClerkAuthGuard(verifier, 'sk_test_secret');
    const { context } = createHttpContext('Bearer expired-token');

    await expect(guard.canActivate(context)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(verifier).toHaveBeenCalledWith('expired-token', 'sk_test_secret');
  });

  it('attaches auth context from standard Clerk v1 JWT claims', async () => {
    const payload: ClerkJwtPayload = {
      sub: 'user_2abc123',
      org_id: 'org_2xyz789',
      org_role: 'org:admin',
    };
    const verifier = vi.fn<ClerkTokenVerifier>().mockResolvedValue(payload);
    const guard = new ClerkAuthGuard(verifier, 'sk_test_secret');
    const { context, request } = createHttpContext('Bearer valid-token');

    const allowed = await guard.canActivate(context);

    expect(allowed).toBe(true);
    expect(request.auth).toEqual({
      userId: 'user_2abc123',
      clerkOrgId: 'org_2xyz789',
      role: 'owner',
      permissions: new Set(ROLE_PERMISSIONS.owner),
    });
  });

  it('attaches auth context from compact Clerk v2 `o` claim with explicit permissions', async () => {
    const payload: ClerkJwtPayload = {
      sub: 'user_2cashier',
      o: {
        id: 'org_2compact',
        rol: 'manager',
        per: ['org:pos:sell', 'org:catalog:read', 'org:unknown:ignored'],
      },
    };
    const verifier = vi.fn<ClerkTokenVerifier>().mockResolvedValue(payload);
    const guard = new ClerkAuthGuard(verifier, 'sk_test_secret');
    const { context, request } = createHttpContext('Bearer compact-token');

    const allowed = await guard.canActivate(context);

    expect(allowed).toBe(true);
    expect(request.auth).toEqual({
      userId: 'user_2cashier',
      clerkOrgId: 'org_2compact',
      role: 'manager',
      permissions: new Set(['pos:sell', 'catalog:read']),
    });
  });

  it('grants full owner permissions to personal accounts without an organization', async () => {
    const payload: ClerkJwtPayload = {
      sub: 'user_personal',
    };
    const verifier = vi.fn<ClerkTokenVerifier>().mockResolvedValue(payload);
    const guard = new ClerkAuthGuard(verifier, 'sk_test_secret');
    const { context, request } = createHttpContext('Bearer personal-token');

    const allowed = await guard.canActivate(context);

    expect(allowed).toBe(true);
    expect(request.auth).toEqual({
      userId: 'user_personal',
      clerkOrgId: null,
      role: 'owner',
      permissions: new Set(ROLE_PERMISSIONS.owner),
    });
  });
});
