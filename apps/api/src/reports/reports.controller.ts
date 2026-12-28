import { Controller, Get, Inject, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type {
  DashboardSummaryResponse,
  ReportsOverviewResponse,
} from '@shelf-sync/shared';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RateLimitGuard } from '../auth/rate-limit.guard';
import { TenantGuard } from '../tenants/tenant.guard';
import { ReportsService } from './reports.service';

@ApiTags('reports')
@ApiBearerAuth()
@Controller('reports')
@UseGuards(ClerkAuthGuard, TenantGuard, RateLimitGuard, PermissionsGuard)
export class ReportsController {
  constructor(
    @Inject(ReportsService) private readonly reportsService: ReportsService,
  ) {}

  @Get('dashboard')
  @RequirePermissions('pos:sell')
  async getDashboard(
    @Req() req: AuthenticatedRequest,
  ): Promise<DashboardSummaryResponse> {
    return this.reportsService.getDashboardSummary(req.tenant!.id, req.auth!);
  }

  @Get('overview')
  @RequirePermissions('reports:operational')
  async getOverview(
    @Req() req: AuthenticatedRequest,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
  ): Promise<ReportsOverviewResponse> {
    return this.reportsService.getOverview(req.tenant!.id, req.auth!, {
      fromDate,
      toDate,
    });
  }
}
