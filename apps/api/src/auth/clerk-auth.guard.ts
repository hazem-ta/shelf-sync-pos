import { verifyToken } from '@clerk/backend';
import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { normalizeClerkRole, resolvePermissions } from '@shelf-sync/shared';
import { loadEnv } from '../config/env';
import type { AuthenticatedRequest } from './auth.types';

export const CLERK_TOKEN_VERIFIER = Symbol('CLERK_TOKEN_VERIFIER');
export const CLERK_SECRET_KEY_OVERRIDE = Symbol('CLERK_SECRET_KEY_OVERRIDE');

export interface ClerkJwtPayload {
  sub?: string;
  org_id?: string | null;
  org_role?: string | null;
  org_permissions?: readonly string[] | string | null;
  o?: {
    id?: string | null;
    rol?: string | null;
    per?: readonly string[] | string | null;
  } | null;
  [key: string]: unknown;
}

export type ClerkTokenVerifier = (
  token: string,
  secretKey: string,
) => Promise<ClerkJwtPayload>;

const BEARER_PREFIX = /^Bearer\s+(.+)$/i;

@Injectable()
export class ClerkAuthGuard implements CanActivate {
  constructor(
    @Optional()
    @Inject(CLERK_TOKEN_VERIFIER)
    private readonly verifier?: ClerkTokenVerifier,
    @Optional()
    @Inject(CLERK_SECRET_KEY_OVERRIDE)
    private readonly secretKeyOverride?: string,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = this.extractBearerToken(req.headers.authorization);
    if (!token) {
      throw new UnauthorizedException('Missing or invalid Authorization header');
    }

    const secretKey = this.secretKeyOverride ?? loadEnv().CLERK_SECRET_KEY;
    if (!secretKey) {
      throw new UnauthorizedException('CLERK_SECRET_KEY is not configured');
    }

    let payload: ClerkJwtPayload;
    try {
      const env = loadEnv();
      const authorizedParties =
        env.NODE_ENV === 'production'
          ? env.WEB_ORIGIN.split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : undefined;
      payload = this.verifier
        ? await this.verifier(token, secretKey)
        : ((await verifyToken(token, {
            secretKey,
            ...(authorizedParties ? { authorizedParties } : {}),
          })) as unknown as ClerkJwtPayload);
    } catch {
      throw new UnauthorizedException('Invalid or expired authentication token');
    }

    const userId = typeof payload?.sub === 'string' ? payload.sub.trim() : '';
    if (!userId) {
      throw new UnauthorizedException('Token payload is missing subject');
    }

    const clerkOrgId = payload.org_id ?? payload.o?.id ?? null;
    const normalizedOrgId =
      clerkOrgId && clerkOrgId.trim().length > 0 ? clerkOrgId.trim() : null;
    const rawRole = payload.org_role ?? payload.o?.rol;
    const rawPerms = payload.org_permissions ?? payload.o?.per;
    const explicitPermissions = Array.isArray(rawPerms)
      ? rawPerms
      : typeof rawPerms === 'string'
        ? rawPerms
            .split(',')
            .map((p) => p.trim())
            .filter(Boolean)
        : undefined;

    const role = normalizedOrgId ? normalizeClerkRole(rawRole) : 'owner';
    const permissions = normalizedOrgId
      ? resolvePermissions(role, explicitPermissions)
      : resolvePermissions('owner');

    req.auth = {
      userId,
      clerkOrgId: normalizedOrgId,
      role,
      permissions,
    };

    return true;
  }

  private extractBearerToken(
    authorizationHeader: string | string[] | undefined,
  ): string | null {
    const header = Array.isArray(authorizationHeader)
      ? authorizationHeader[0]
      : authorizationHeader;
    if (!header) {
      return null;
    }

    const match = BEARER_PREFIX.exec(header.trim());
    if (!match?.[1]) {
      return null;
    }

    const token = match[1].trim();
    return token.length > 0 ? token : null;
  }
}
