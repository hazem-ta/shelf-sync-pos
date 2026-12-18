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
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type {
  ExpenseResponse,
  OwnerTransactionResponse,
  SafesSummaryResponse,
  SafeTransferResponse,
} from '@shelf-sync/shared';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RateLimitGuard } from '../auth/rate-limit.guard';
import { TenantGuard } from '../tenants/tenant.guard';
import {
  type OpeningBalancesUpdateResponse,
  SafesService,
} from './safes.service';

@ApiTags('safes')
@ApiBearerAuth()
@Controller('safes')
@UseGuards(ClerkAuthGuard, TenantGuard, RateLimitGuard, PermissionsGuard)
export class SafesController {
  constructor(
    @Inject(SafesService) private readonly safesService: SafesService,
  ) {}

  @Get('summary')
  @RequirePermissions('safes:expenses')
  async getSummary(
    @Req() req: AuthenticatedRequest,
  ): Promise<SafesSummaryResponse> {
    return this.safesService.getSummary(req.tenant!.id, req.auth!);
  }

  @Put('opening-balances')
  @RequirePermissions('safes:manage')
  async updateOpeningBalances(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ): Promise<OpeningBalancesUpdateResponse> {
    return this.safesService.updateOpeningBalances(req.tenant!.id, body);
  }

  @Post('expenses')
  @RequirePermissions('safes:expenses')
  async createExpense(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
    @Headers('idempotency-key') idempotencyKey?: string,
  ): Promise<ExpenseResponse> {
    return this.safesService.createExpense(
      req.tenant!.id,
      body,
      req.auth!,
      idempotencyKey,
    );
  }

  @Post('expenses/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('safes:expenses')
  async cancelExpense(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ): Promise<ExpenseResponse> {
    return this.safesService.cancelExpense(req.tenant!.id, id, body, req.auth!);
  }

  @Post('transfers')
  @RequirePermissions('safes:manage')
  async createTransfer(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
    @Headers('idempotency-key') idempotencyKey?: string,
  ): Promise<SafeTransferResponse> {
    return this.safesService.createTransfer(
      req.tenant!.id,
      body,
      req.auth!,
      idempotencyKey,
    );
  }

  @Post('transfers/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('safes:manage')
  async cancelTransfer(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ): Promise<SafeTransferResponse> {
    return this.safesService.cancelTransfer(
      req.tenant!.id,
      id,
      body,
      req.auth!,
    );
  }

  @Post('owner-transactions')
  @RequirePermissions('safes:manage')
  async createOwnerTransaction(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
    @Headers('idempotency-key') idempotencyKey?: string,
  ): Promise<OwnerTransactionResponse> {
    return this.safesService.createOwnerTransaction(
      req.tenant!.id,
      body,
      req.auth!,
      idempotencyKey,
    );
  }

  @Post('owner-transactions/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('safes:manage')
  async cancelOwnerTransaction(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ): Promise<OwnerTransactionResponse> {
    return this.safesService.cancelOwnerTransaction(
      req.tenant!.id,
      id,
      body,
      req.auth!,
    );
  }
}
