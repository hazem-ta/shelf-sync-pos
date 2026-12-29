import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import type { PlanStatus, PlanTier } from '@shelf-sync/shared';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { TenantsService } from './tenants.service';

@Injectable()
export class TenantGuard implements CanActivate {
  constructor(
    @Inject(TenantsService) private readonly tenantsService: TenantsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const tenantKey =
      req.auth?.clerkOrgId ||
      (req.auth?.userId ? `personal:${req.auth.userId}` : null);

    if (!tenantKey) {
      throw new ForbiddenException(
        'Authenticated user or organization is required',
      );
    }

    const tenant =
      await this.tenantsService.resolveOrProvisionByClerkOrg(tenantKey);

    if (tenant.planStatus === 'suspended') {
      throw new ForbiddenException('Tenant subscription is suspended');
    }

    req.tenant = {
      id: tenant.id,
      clerkOrgId: tenant.clerkOrgId,
      planTier: tenant.planTier as PlanTier,
      planStatus: tenant.planStatus as PlanStatus,
    };

    return true;
  }
}
