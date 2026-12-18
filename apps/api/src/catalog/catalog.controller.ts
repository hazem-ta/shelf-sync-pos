import {
  Body,
  Controller,
  Get,
  Headers,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type {
  CategoryResponse,
  ProductResponse,
  UnitResponse,
} from '@shelf-sync/shared';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RateLimitGuard } from '../auth/rate-limit.guard';
import { TenantGuard } from '../tenants/tenant.guard';
import { CatalogService, type OpeningStockResult } from './catalog.service';

@ApiTags('catalog')
@ApiBearerAuth()
@Controller('catalog')
@UseGuards(ClerkAuthGuard, TenantGuard, RateLimitGuard, PermissionsGuard)
export class CatalogController {
  constructor(
    @Inject(CatalogService) private readonly catalogService: CatalogService,
  ) {}

  @Get('categories')
  @RequirePermissions('catalog:read')
  async listCategories(
    @Req() req: AuthenticatedRequest,
  ): Promise<CategoryResponse[]> {
    return this.catalogService.listCategories(req.tenant!.id);
  }

  @Post('categories')
  @RequirePermissions('catalog:manage')
  async createCategory(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ): Promise<CategoryResponse> {
    return this.catalogService.createCategory(req.tenant!.id, body);
  }

  @Patch('categories/:id')
  @RequirePermissions('catalog:manage')
  async updateCategory(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<CategoryResponse> {
    return this.catalogService.updateCategory(req.tenant!.id, id, body);
  }

  @Get('units')
  @RequirePermissions('catalog:read')
  async listUnits(
    @Req() req: AuthenticatedRequest,
  ): Promise<UnitResponse[]> {
    return this.catalogService.listUnits(req.tenant!.id);
  }

  @Post('units')
  @RequirePermissions('catalog:manage')
  async createUnit(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ): Promise<UnitResponse> {
    return this.catalogService.createUnit(req.tenant!.id, body);
  }

  @Get('products')
  @RequirePermissions('catalog:read')
  async listProducts(
    @Req() req: AuthenticatedRequest,
    @Query('search') search?: string,
    @Query('categoryId') categoryId?: string,
    @Query('lowStockOnly') lowStockOnly?: string,
    @Query('includeInactive') includeInactive?: string,
  ): Promise<ProductResponse[]> {
    return this.catalogService.listProducts(req.tenant!.id, req.auth!, {
      search,
      categoryId,
      lowStockOnly: lowStockOnly === 'true' || lowStockOnly === '1',
      includeInactive: includeInactive === 'true' || includeInactive === '1',
    });
  }

  @Get('products/lookup')
  @RequirePermissions('catalog:read')
  async lookupProductByCode(
    @Req() req: AuthenticatedRequest,
    @Query('code') code = '',
  ): Promise<ProductResponse> {
    return this.catalogService.lookupProductByCode(
      req.tenant!.id,
      req.auth!,
      code,
    );
  }

  @Post('products')
  @RequirePermissions('catalog:manage')
  async createProduct(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ): Promise<ProductResponse> {
    return this.catalogService.createProduct(req.tenant!.id, req.auth!, body);
  }

  @Patch('products/:id')
  @RequirePermissions('catalog:manage')
  async updateProduct(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<ProductResponse> {
    return this.catalogService.updateProduct(
      req.tenant!.id,
      req.auth!,
      id,
      body,
    );
  }

  @Post('opening-stock')
  @RequirePermissions('catalog:manage', 'settings:manage')
  async submitOpeningStock(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
    @Headers('idempotency-key') idempotencyKey?: string,
  ): Promise<OpeningStockResult> {
    return this.catalogService.submitOpeningStock(
      req.tenant!.id,
      body,
      idempotencyKey,
    );
  }
}
