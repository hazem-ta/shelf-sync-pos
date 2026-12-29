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
  PurchaseReturnResponse,
  SaleReturnResponse,
} from '@shelf-sync/shared';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RateLimitGuard } from '../auth/rate-limit.guard';
import { TenantGuard } from '../tenants/tenant.guard';
import { ReturnsService } from './returns.service';

@ApiTags('returns')
@ApiBearerAuth()
@Controller('returns')
@UseGuards(ClerkAuthGuard, TenantGuard, RateLimitGuard, PermissionsGuard)
export class ReturnsController {
  constructor(
    @Inject(ReturnsService) private readonly returnsService: ReturnsService,
  ) {}

  @Get('sales')
  @RequirePermissions('returns:manage')
  async listSaleReturns(
    @Req() req: AuthenticatedRequest,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('customerId', new ParseUUIDPipe({ optional: true }))
    customerId?: string,
    @Query('includeCancelled') includeCancelled?: string,
  ): Promise<SaleReturnResponse[]> {
    return this.returnsService.listSaleReturns(req.tenant!.id, req.auth!, {
      fromDate,
      toDate,
      partyId: customerId,
      includeCancelled: includeCancelled === 'true',
    });
  }

  @Post('sales')
  @RequirePermissions('returns:manage')
  async createSaleReturn(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
    @Headers('idempotency-key') idempotencyKey?: string,
  ): Promise<SaleReturnResponse> {
    return this.returnsService.createSaleReturn(
      req.tenant!.id,
      body,
      req.auth!,
      idempotencyKey,
    );
  }

  @Post('sales/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('returns:manage')
  async cancelSaleReturn(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ): Promise<SaleReturnResponse> {
    return this.returnsService.cancelSaleReturn(
      req.tenant!.id,
      id,
      body,
      req.auth!,
    );
  }

  @Get('purchases')
  @RequirePermissions('returns:manage', 'purchases:manage')
  async listPurchaseReturns(
    @Req() req: AuthenticatedRequest,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('supplierId', new ParseUUIDPipe({ optional: true }))
    supplierId?: string,
    @Query('includeCancelled') includeCancelled?: string,
  ): Promise<PurchaseReturnResponse[]> {
    return this.returnsService.listPurchaseReturns(req.tenant!.id, {
      fromDate,
      toDate,
      partyId: supplierId,
      includeCancelled: includeCancelled === 'true',
    });
  }

  @Post('purchases')
  @RequirePermissions('returns:manage', 'purchases:manage')
  async createPurchaseReturn(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
    @Headers('idempotency-key') idempotencyKey?: string,
  ): Promise<PurchaseReturnResponse> {
    return this.returnsService.createPurchaseReturn(
      req.tenant!.id,
      body,
      req.auth!,
      idempotencyKey,
    );
  }

  @Post('purchases/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('returns:manage', 'purchases:manage')
  async cancelPurchaseReturn(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ): Promise<PurchaseReturnResponse> {
    return this.returnsService.cancelPurchaseReturn(
      req.tenant!.id,
      id,
      body,
      req.auth!,
    );
  }
}
