import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  type EmailDispatchResponse,
  sendLowStockAlertSchema,
} from '@shelf-sync/shared';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RateLimitGuard } from '../auth/rate-limit.guard';
import { TenantGuard } from '../tenants/tenant.guard';
import { NotificationsService } from './notifications.service';

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
@UseGuards(ClerkAuthGuard, TenantGuard, RateLimitGuard, PermissionsGuard)
export class NotificationsController {
  constructor(
    @Inject(NotificationsService)
    private readonly notificationsService: NotificationsService,
  ) {}

  @Post('low-stock-alert')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('catalog:manage')
  async sendLowStockAlert(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ): Promise<EmailDispatchResponse> {
    const parsed = sendLowStockAlertSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات البريد الإلكتروني غير صالحة',
        errors: parsed.error.flatten(),
      });
    }
    return this.notificationsService.sendLowStockAlert(
      req.tenant!.id,
      parsed.data.to,
    );
  }
}
