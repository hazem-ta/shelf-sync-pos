import { Controller, Get, Inject, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { ReconciliationSummaryResponse } from '@shelf-sync/shared';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RateLimitGuard } from '../auth/rate-limit.guard';
import { DatabaseService } from '../database/database.service';
import { TenantGuard } from '../tenants/tenant.guard';
import { BalanceService } from './balance.service';

@ApiTags('reconciliation')
@ApiBearerAuth()
@Controller('reconciliation')
@UseGuards(ClerkAuthGuard, TenantGuard, RateLimitGuard, PermissionsGuard)
export class ReconciliationController {
  constructor(
    @Inject(DatabaseService) private readonly databaseService: DatabaseService,
    @Inject(BalanceService) private readonly balanceService: BalanceService,
  ) {}

  @Get('summary')
  @RequirePermissions('reports:profit')
  async getSummary(
    @Req() req: AuthenticatedRequest,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
  ): Promise<ReconciliationSummaryResponse> {
    const tenantId = req.tenant!.id;
    return this.databaseService.withTenant(tenantId, (tx) =>
      this.balanceService.computeReconciliationSummary(tx, tenantId, {
        fromDate,
        toDate,
      }),
    );
  }
}
