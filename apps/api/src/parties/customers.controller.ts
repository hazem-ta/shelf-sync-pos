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
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { PartyResponse, PartyStatementResponse } from '@shelf-sync/shared';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RateLimitGuard } from '../auth/rate-limit.guard';
import { TenantGuard } from '../tenants/tenant.guard';
import {
  PartiesService,
  type PartyPaymentMutationResponse,
} from './parties.service';

@ApiTags('customers')
@ApiBearerAuth()
@Controller('customers')
@UseGuards(ClerkAuthGuard, TenantGuard, RateLimitGuard, PermissionsGuard)
export class CustomersController {
  constructor(
    @Inject(PartiesService) private readonly partiesService: PartiesService,
  ) {}

  @Get()
  @RequirePermissions('parties:read')
  async list(
    @Req() req: AuthenticatedRequest,
    @Query('search') search?: string,
    @Query('hasBalanceOnly') hasBalanceOnly?: string,
    @Query('includeInactive') includeInactive?: string,
  ): Promise<PartyResponse[]> {
    return this.partiesService.listCustomers(req.tenant!.id, {
      search,
      hasBalanceOnly: hasBalanceOnly === 'true',
      includeInactive: includeInactive === 'true',
    });
  }

  @Post()
  @RequirePermissions('parties:read')
  async create(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ): Promise<PartyResponse> {
    return this.partiesService.createCustomer(req.tenant!.id, body, req.auth!);
  }

  @Patch(':id')
  @RequirePermissions('parties:manage')
  async update(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ): Promise<PartyResponse> {
    return this.partiesService.updateCustomer(req.tenant!.id, id, body);
  }

  @Get(':id/statement')
  @RequirePermissions('parties:read')
  async getStatement(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PartyStatementResponse> {
    return this.partiesService.getCustomerStatement(req.tenant!.id, id);
  }

  @Post(':id/payments')
  @RequirePermissions('parties:manage')
  async createPayment(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
    @Headers('idempotency-key') idempotencyKey?: string,
  ): Promise<PartyPaymentMutationResponse> {
    return this.partiesService.createCustomerPayment(
      req.tenant!.id,
      id,
      body,
      req.auth!,
      idempotencyKey,
    );
  }

  @Post(':id/payments/:paymentId/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('parties:manage')
  async cancelPayment(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
    @Body() body: unknown,
  ): Promise<PartyPaymentMutationResponse> {
    return this.partiesService.cancelCustomerPayment(
      req.tenant!.id,
      id,
      paymentId,
      body,
      req.auth!,
    );
  }
}
