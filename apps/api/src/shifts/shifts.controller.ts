import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { ShiftResponse } from '@shelf-sync/shared';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RateLimitGuard } from '../auth/rate-limit.guard';
import { TenantGuard } from '../tenants/tenant.guard';
import { ShiftsService } from './shifts.service';

@ApiTags('shifts')
@ApiBearerAuth()
@Controller('shifts')
@UseGuards(ClerkAuthGuard, TenantGuard, RateLimitGuard, PermissionsGuard)
export class ShiftsController {
  constructor(
    @Inject(ShiftsService) private readonly shiftsService: ShiftsService,
  ) {}

  @Get()
  @RequirePermissions('pos:sell')
  async listShifts(
    @Req() req: AuthenticatedRequest,
  ): Promise<ShiftResponse[]> {
    return this.shiftsService.listShifts(req.tenant!.id, req.auth!);
  }

  @Get('active')
  @RequirePermissions('pos:sell')
  async getActiveShift(
    @Req() req: AuthenticatedRequest,
  ): Promise<ShiftResponse | null> {
    return this.shiftsService.getActiveShift(req.tenant!.id, req.auth!);
  }

  @Post('open')
  @RequirePermissions('pos:sell')
  async openShift(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ): Promise<ShiftResponse> {
    return this.shiftsService.openShift(req.tenant!.id, body, req.auth!);
  }

  @Post(':id/close')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('pos:sell')
  async closeShift(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ): Promise<ShiftResponse> {
    return this.shiftsService.closeShift(req.tenant!.id, id, body, req.auth!);
  }
}
