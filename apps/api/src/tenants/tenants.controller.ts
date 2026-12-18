import {
  Body,
  Controller,
  Get,
  Inject,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { TenantContextResponse } from '@shelf-sync/shared';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { TenantGuard } from './tenant.guard';
import { TenantsService } from './tenants.service';

@ApiTags('tenants')
@ApiBearerAuth()
@Controller('tenants')
export class TenantsController {
  constructor(
    @Inject(TenantsService) private readonly tenantsService: TenantsService,
  ) {}

  @Get('me')
  @UseGuards(ClerkAuthGuard, TenantGuard)
  async getMe(
    @Req() req: AuthenticatedRequest,
  ): Promise<TenantContextResponse> {
    return this.tenantsService.getTenantContext(req.tenant!.id, req.auth!);
  }

  @Post('onboarding')
  @UseGuards(ClerkAuthGuard, TenantGuard, PermissionsGuard)
  @RequirePermissions('settings:manage')
  async completeOnboarding(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ): Promise<TenantContextResponse> {
    return this.tenantsService.completeOnboarding(
      req.tenant!.id,
      body,
      req.auth!,
    );
  }

  @Patch('settings')
  @UseGuards(ClerkAuthGuard, TenantGuard, PermissionsGuard)
  @RequirePermissions('settings:manage')
  async updateSettings(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ): Promise<TenantContextResponse> {
    return this.tenantsService.updateSettings(req.tenant!.id, body, req.auth!);
  }
}
