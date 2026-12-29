import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type {
  PaymentStatusFilter,
  PurchaseDetailResponse,
  PurchaseResponse,
} from '@shelf-sync/shared';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RateLimitGuard } from '../auth/rate-limit.guard';
import { TenantGuard } from '../tenants/tenant.guard';
import { PurchasesService } from './purchases.service';

@ApiTags('purchases')
@ApiBearerAuth()
@Controller('purchases')
@UseGuards(ClerkAuthGuard, TenantGuard, RateLimitGuard, PermissionsGuard)
export class PurchasesController {
  constructor(
    @Inject(PurchasesService)
    private readonly purchasesService: PurchasesService,
  ) {}

  @Get()
  @RequirePermissions('purchases:manage')
  async listPurchases(
    @Req() req: AuthenticatedRequest,
    @Query('search') search?: string,
    @Query('supplierId', new ParseUUIDPipe({ optional: true }))
    supplierId?: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('paymentStatus') paymentStatus?: PaymentStatusFilter,
    @Query('includeCancelled') includeCancelled?: string,
  ): Promise<PurchaseResponse[]> {
    return this.purchasesService.listPurchases(req.tenant!.id, {
      search,
      supplierId,
      fromDate,
      toDate,
      paymentStatus,
      includeCancelled: includeCancelled === 'true',
    });
  }

  @Get(':id')
  @RequirePermissions('purchases:manage')
  async getPurchase(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PurchaseDetailResponse> {
    return this.purchasesService.getPurchaseById(req.tenant!.id, id);
  }

  @Post()
  @RequirePermissions('purchases:manage')
  async createPurchase(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
    @Headers('idempotency-key') idempotencyKey?: string,
  ): Promise<PurchaseDetailResponse> {
    return this.purchasesService.createPurchase(
      req.tenant!.id,
      body,
      req.auth!,
      idempotencyKey,
    );
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('purchases:manage')
  async cancelPurchase(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ): Promise<PurchaseDetailResponse> {
    return this.purchasesService.cancelPurchase(
      req.tenant!.id,
      id,
      body,
      req.auth!,
    );
  }
}
