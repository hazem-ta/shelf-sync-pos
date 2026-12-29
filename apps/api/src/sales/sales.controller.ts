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
  EmailDispatchResponse,
  PaymentStatusFilter,
  SaleDetailResponse,
  SaleResponse,
} from '@shelf-sync/shared';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RateLimitGuard } from '../auth/rate-limit.guard';
import { TenantGuard } from '../tenants/tenant.guard';
import { SalesService } from './sales.service';

@ApiTags('sales')
@ApiBearerAuth()
@Controller('sales')
@UseGuards(ClerkAuthGuard, TenantGuard, RateLimitGuard, PermissionsGuard)
export class SalesController {
  constructor(
    @Inject(SalesService) private readonly salesService: SalesService,
  ) {}

  @Get()
  @RequirePermissions('pos:sell')
  async listSales(
    @Req() req: AuthenticatedRequest,
    @Query('search') search?: string,
    @Query('customerId', new ParseUUIDPipe({ optional: true }))
    customerId?: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('paymentStatus') paymentStatus?: PaymentStatusFilter,
    @Query('includeCancelled') includeCancelled?: string,
  ): Promise<SaleResponse[]> {
    return this.salesService.listSales(req.tenant!.id, req.auth!, {
      search,
      customerId,
      fromDate,
      toDate,
      paymentStatus,
      includeCancelled: includeCancelled === 'true',
    });
  }

  @Get(':id')
  @RequirePermissions('pos:sell')
  async getSale(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<SaleDetailResponse> {
    return this.salesService.getSaleById(req.tenant!.id, req.auth!, id);
  }

  @Post()
  @RequirePermissions('pos:sell')
  async createSale(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
    @Headers('idempotency-key') idempotencyKey?: string,
  ): Promise<SaleDetailResponse> {
    return this.salesService.createSale(
      req.tenant!.id,
      body,
      req.auth!,
      idempotencyKey,
    );
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('returns:manage')
  async cancelSale(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ): Promise<SaleDetailResponse> {
    return this.salesService.cancelSale(req.tenant!.id, id, body, req.auth!);
  }

  @Post(':id/email')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('pos:sell')
  async emailSale(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ): Promise<EmailDispatchResponse> {
    return this.salesService.emailSaleInvoice(
      req.tenant!.id,
      id,
      body,
      req.auth!,
    );
  }
}
