import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  BUSINESS_PRESET_DEFINITIONS,
  type BusinessPreset,
  type CategoryResponse,
  createCategorySchema,
  createProductSchema,
  createUnitSchema,
  normalizeDigits,
  normalizeName,
  type ProductResponse,
  submitOpeningStockSchema,
  type UnitResponse,
  updateCategorySchema,
  updateProductSchema,
} from '@shelf-sync/shared';
import { and, asc, eq, gt, ilike, inArray, lte, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { AuthContext } from '../auth/auth.types';
import {
  DatabaseService,
  type TenantTransaction,
} from '../database/database.service';
import { parsePgBigInt } from '../database/pg-helpers';
import {
  type CategoryRow,
  categories,
  type ProductRow,
  products,
  tenantSettings,
  tenants,
  type UnitRow,
  units,
} from '../database/schema';
import { BalanceService } from '../domain/balance.service';
import { IdempotencyService } from '../domain/idempotency.service';
import { StorageService } from '../storage/storage.service';

export interface ListProductsQuery {
  search?: string;
  categoryId?: string;
  lowStockOnly?: boolean;
  includeInactive?: boolean;
}

export interface OpeningStockResult {
  openingStockDone: true;
  updatedCount: number;
}

const uuidSchema = z.string().uuid('المعرف غير صالح');

function parseUuidOrThrow(value: string, message = 'المعرف غير صالح'): string {
  const parsed = uuidSchema.safeParse(value);
  if (!parsed.success) {
    throw new BadRequestException(message);
  }
  return parsed.data;
}

function normalizeBarcode(value: string | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  const normalized = normalizeDigits(value).trim();
  return normalized.length > 0 ? normalized : null;
}

function normalizeSku(value: string | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function extractPgError(
  err: unknown,
): { code?: string; constraint?: string } | null {
  if (!err || typeof err !== 'object') {
    return null;
  }
  const record = err as {
    code?: unknown;
    constraint?: unknown;
    cause?: unknown;
  };
  if (typeof record.code === 'string') {
    return {
      code: record.code,
      constraint:
        typeof record.constraint === 'string' ? record.constraint : undefined,
    };
  }
  if (record.cause && typeof record.cause === 'object') {
    const cause = record.cause as { code?: unknown; constraint?: unknown };
    if (typeof cause.code === 'string') {
      return {
        code: cause.code,
        constraint:
          typeof cause.constraint === 'string' ? cause.constraint : undefined,
      };
    }
  }
  return null;
}

function mapProductUniqueError(err: unknown): never {
  const pgErr = extractPgError(err);
  if (pgErr?.code === '23505') {
    switch (pgErr.constraint) {
      case 'products_tenant_name_unit_uidx':
        throw new ConflictException('يوجد صنف مسجل بنفس الاسم والوحدة الصغرى');
      case 'products_tenant_barcode_uidx':
        throw new ConflictException('الباركود مسجل لصنف آخر');
      case 'products_tenant_sku_uidx':
        throw new ConflictException('رمز SKU مسجل لصنف آخر');
      default:
        throw new ConflictException('بيانات الصنف مسجلة لصنف آخر بالفعل');
    }
  }
  throw err;
}

function mapCategoryUniqueError(err: unknown): never {
  const pgErr = extractPgError(err);
  if (pgErr?.code === '23505') {
    throw new ConflictException('اسم الفئة موجود بالفعل');
  }
  throw err;
}

function validateMergedDualUnit(data: {
  minorUnitLabel: string;
  majorUnitLabel: string | null;
  majorFactor: number | null;
  majorSellPrice: number | null;
}): void {
  const hasMajorLabel =
    typeof data.majorUnitLabel === 'string' &&
    data.majorUnitLabel.trim().length > 0;

  if (hasMajorLabel) {
    if (
      data.majorFactor === null ||
      data.majorFactor === undefined ||
      !Number.isInteger(data.majorFactor) ||
      data.majorFactor < 2
    ) {
      throw new BadRequestException(
        'معامل التحويل للوحدة الكبرى مطلوب (2 على الأقل)',
      );
    }
    if (
      normalizeName(data.majorUnitLabel!) === normalizeName(data.minorUnitLabel)
    ) {
      throw new BadRequestException(
        'يجب أن تختلف الوحدة الكبرى عن الوحدة الصغرى',
      );
    }
  } else {
    if (data.majorFactor !== null && data.majorFactor !== undefined) {
      throw new BadRequestException(
        'لا يمكن تحديد معامل التحويل بدون اسم الوحدة الكبرى',
      );
    }
    if (data.majorSellPrice !== null && data.majorSellPrice !== undefined) {
      throw new BadRequestException(
        'لا يمكن تحديد سعر الوحدة الكبرى بدون اسم الوحدة الكبرى',
      );
    }
  }
}

@Injectable()
export class CatalogService {
  constructor(
    @Inject(DatabaseService) private readonly databaseService: DatabaseService,
    @Inject(BalanceService) private readonly balanceService: BalanceService,
    @Inject(IdempotencyService)
    private readonly idempotencyService: IdempotencyService,
    @Inject(StorageService) private readonly storageService: StorageService,
  ) {}

  async listCategories(tenantId: string): Promise<CategoryResponse[]> {
    return this.databaseService.withTenant(tenantId, async (tx) => {
      let rows = await tx
        .select()
        .from(categories)
        .where(eq(categories.tenantId, tenantId))
        .orderBy(asc(categories.sortOrder), asc(categories.createdAt));

      if (rows.length === 0) {
        const preset = await this.getTenantPreset(tx, tenantId);
        const defaults = BUSINESS_PRESET_DEFINITIONS[preset].defaultCategories;
        if (defaults.length > 0) {
          await tx
            .insert(categories)
            .values(
              defaults.map((name, index) => ({
                tenantId,
                name,
                normalizedName: normalizeName(name),
                sortOrder: index,
              })),
            )
            .onConflictDoNothing({
              target: [categories.tenantId, categories.normalizedName],
            });

          rows = await tx
            .select()
            .from(categories)
            .where(eq(categories.tenantId, tenantId))
            .orderBy(asc(categories.sortOrder), asc(categories.createdAt));
        }
      }

      return rows.map((row) => this.formatCategory(row));
    });
  }

  async createCategory(
    tenantId: string,
    rawInput: unknown,
  ): Promise<CategoryResponse> {
    const parsed = createCategorySchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات الفئة غير صالحة',
        errors: parsed.error.flatten(),
      });
    }

    const input = parsed.data;
    const normalizedName = normalizeName(input.name);

    return this.databaseService.withTenant(tenantId, async (tx) => {
      const [existing] = await tx
        .select({ id: categories.id })
        .from(categories)
        .where(
          and(
            eq(categories.tenantId, tenantId),
            eq(categories.normalizedName, normalizedName),
          ),
        )
        .limit(1);

      if (existing) {
        throw new ConflictException('اسم الفئة موجود بالفعل');
      }

      try {
        const [created] = await tx
          .insert(categories)
          .values({
            tenantId,
            name: input.name,
            normalizedName,
            sortOrder: input.sortOrder,
          })
          .returning();

        return this.formatCategory(created);
      } catch (err) {
        mapCategoryUniqueError(err);
      }
    });
  }

  async updateCategory(
    tenantId: string,
    categoryId: string,
    rawInput: unknown,
  ): Promise<CategoryResponse> {
    const validId = parseUuidOrThrow(categoryId, 'معرف الفئة غير صالح');
    const parsed = updateCategorySchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات تحديث الفئة غير صالحة',
        errors: parsed.error.flatten(),
      });
    }

    const input = parsed.data;

    return this.databaseService.withTenant(tenantId, async (tx) => {
      const [existing] = await tx
        .select()
        .from(categories)
        .where(
          and(eq(categories.tenantId, tenantId), eq(categories.id, validId)),
        )
        .limit(1);

      if (!existing) {
        throw new NotFoundException('الفئة غير موجودة');
      }

      const patch: Partial<typeof categories.$inferInsert> = {};
      if (input.name !== undefined) {
        const normalizedName = normalizeName(input.name);
        if (normalizedName !== existing.normalizedName) {
          const [duplicate] = await tx
            .select({ id: categories.id })
            .from(categories)
            .where(
              and(
                eq(categories.tenantId, tenantId),
                eq(categories.normalizedName, normalizedName),
              ),
            )
            .limit(1);
          if (duplicate) {
            throw new ConflictException('اسم الفئة موجود بالفعل');
          }
        }
        patch.name = input.name;
        patch.normalizedName = normalizedName;
      }
      if (input.sortOrder !== undefined) {
        patch.sortOrder = input.sortOrder;
      }
      if (input.isActive !== undefined) {
        patch.isActive = input.isActive;
      }

      if (Object.keys(patch).length === 0) {
        return this.formatCategory(existing);
      }

      try {
        const [updated] = await tx
          .update(categories)
          .set(patch)
          .where(
            and(eq(categories.tenantId, tenantId), eq(categories.id, validId)),
          )
          .returning();

        return this.formatCategory(updated);
      } catch (err) {
        mapCategoryUniqueError(err);
      }
    });
  }

  async listUnits(tenantId: string): Promise<UnitResponse[]> {
    return this.databaseService.withTenant(tenantId, async (tx) => {
      let rows = await tx
        .select()
        .from(units)
        .where(eq(units.tenantId, tenantId))
        .orderBy(asc(units.createdAt), asc(units.name));

      if (rows.length === 0) {
        const preset = await this.getTenantPreset(tx, tenantId);
        const defaults = BUSINESS_PRESET_DEFINITIONS[preset].defaultUnits;
        if (defaults.length > 0) {
          await tx
            .insert(units)
            .values(
              defaults.map((name) => ({
                tenantId,
                name,
                normalizedName: normalizeName(name),
              })),
            )
            .onConflictDoNothing({
              target: [units.tenantId, units.normalizedName],
            });

          rows = await tx
            .select()
            .from(units)
            .where(eq(units.tenantId, tenantId))
            .orderBy(asc(units.createdAt), asc(units.name));
        }
      }

      return rows.map((row) => this.formatUnit(row));
    });
  }

  async createUnit(
    tenantId: string,
    rawInput: unknown,
  ): Promise<UnitResponse> {
    const parsed = createUnitSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات الوحدة غير صالحة',
        errors: parsed.error.flatten(),
      });
    }

    const input = parsed.data;
    const normalizedName = normalizeName(input.name);

    return this.databaseService.withTenant(tenantId, async (tx) => {
      const [inserted] = await tx
        .insert(units)
        .values({
          tenantId,
          name: input.name,
          normalizedName,
        })
        .onConflictDoNothing({
          target: [units.tenantId, units.normalizedName],
        })
        .returning();

      if (inserted) {
        return this.formatUnit(inserted);
      }

      const [existing] = await tx
        .select()
        .from(units)
        .where(
          and(
            eq(units.tenantId, tenantId),
            eq(units.normalizedName, normalizedName),
          ),
        )
        .limit(1);

      if (!existing) {
        throw new NotFoundException('تعذر العثور على الوحدة بعد إنشائها');
      }

      return this.formatUnit(existing);
    });
  }

  async listProducts(
    tenantId: string,
    auth: AuthContext,
    query: ListProductsQuery = {},
  ): Promise<ProductResponse[]> {
    const validCategoryId = query.categoryId
      ? parseUuidOrThrow(query.categoryId, 'معرف الفئة غير صالح')
      : undefined;

    return this.databaseService.withTenant(tenantId, async (tx) => {
      const conditions = [eq(products.tenantId, tenantId)];

      if (!query.includeInactive) {
        conditions.push(eq(products.isActive, true));
      }

      if (validCategoryId) {
        conditions.push(eq(products.categoryId, validCategoryId));
      }

      if (query.lowStockOnly) {
        conditions.push(gt(products.lowStockThreshold, 0));
        conditions.push(lte(products.stockQty, products.lowStockThreshold));
      }

      const trimmedSearch = query.search?.trim();
      if (trimmedSearch) {
        const normalizedSearch = normalizeName(trimmedSearch);
        const digitSearch = normalizeDigits(trimmedSearch);
        const searchFilters = [
          ilike(products.company, `%${trimmedSearch}%`),
          ilike(products.sku, `%${trimmedSearch}%`),
        ];
        if (normalizedSearch) {
          searchFilters.push(
            ilike(products.normalizedName, `%${normalizedSearch}%`),
          );
        }
        if (digitSearch) {
          searchFilters.push(ilike(products.barcode, `%${digitSearch}%`));
        }
        conditions.push(or(...searchFilters)!);
      }

      const rows = await tx
        .select({
          product: products,
          categoryName: categories.name,
        })
        .from(products)
        .leftJoin(
          categories,
          and(
            eq(products.categoryId, categories.id),
            eq(categories.tenantId, tenantId),
          ),
        )
        .where(and(...conditions))
        .orderBy(asc(products.name));

      return Promise.all(
        rows.map((row) =>
          this.formatProduct(row.product, row.categoryName ?? null, auth),
        ),
      );
    });
  }

  async lookupProductByCode(
    tenantId: string,
    auth: AuthContext,
    rawCode: string,
  ): Promise<ProductResponse> {
    const trimmed = rawCode.trim();
    if (!trimmed) {
      throw new BadRequestException('يرجى إدخال الباركود أو رمز SKU للبحث');
    }

    const normalizedBarcode = normalizeDigits(trimmed);

    return this.databaseService.withTenant(tenantId, async (tx) => {
      const [row] = await tx
        .select({
          product: products,
          categoryName: categories.name,
        })
        .from(products)
        .leftJoin(
          categories,
          and(
            eq(products.categoryId, categories.id),
            eq(categories.tenantId, tenantId),
          ),
        )
        .where(
          and(
            eq(products.tenantId, tenantId),
            eq(products.isActive, true),
            or(
              eq(products.barcode, normalizedBarcode),
              eq(products.sku, trimmed),
            ),
          ),
        )
        .limit(1);

      if (!row) {
        throw new NotFoundException(
          'لم يتم العثور على صنف نشط بهذا الباركود أو الرمز',
        );
      }

      return this.formatProduct(row.product, row.categoryName ?? null, auth);
    });
  }

  async createProduct(
    tenantId: string,
    auth: AuthContext,
    rawInput: unknown,
  ): Promise<ProductResponse> {
    const parsed = createProductSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات الصنف غير صالحة',
        errors: parsed.error.flatten(),
      });
    }

    const input = parsed.data;
    const normalizedProductName = normalizeName(input.name);
    const normalizedMinorUnit = normalizeName(input.minorUnitLabel);
    const barcode = normalizeBarcode(input.barcode);
    const sku = normalizeSku(input.sku);
    const majorUnitLabel = input.majorUnitLabel ?? null;

    if (input.imageObjectKey !== null) {
      this.storageService.assertKeyBelongsToTenant(
        tenantId,
        input.imageObjectKey,
        'products',
      );
    }

    return this.databaseService.withTenant(tenantId, async (tx) => {
      let categoryName: string | null = null;
      if (input.categoryId !== null) {
        categoryName = await this.verifyCategoryBelongsToTenant(
          tx,
          tenantId,
          input.categoryId,
        );
      }

      await this.ensureUnitsExist(
        tx,
        tenantId,
        majorUnitLabel
          ? [input.minorUnitLabel, majorUnitLabel]
          : [input.minorUnitLabel],
      );

      try {
        const [created] = await tx
          .insert(products)
          .values({
            tenantId,
            categoryId: input.categoryId,
            name: input.name,
            normalizedName: normalizedProductName,
            company: input.company,
            sku,
            barcode,
            minorUnitLabel: input.minorUnitLabel,
            normalizedMinorUnit,
            majorUnitLabel,
            majorFactor: input.majorFactor,
            minorSellPrice: input.minorSellPrice,
            majorSellPrice: input.majorSellPrice,
            unitCost: input.unitCost,
            lowStockThreshold: input.lowStockThreshold,
            imageObjectKey: input.imageObjectKey,
            notes: input.notes,
          })
          .returning();

        return this.formatProduct(created, categoryName, auth);
      } catch (err) {
        mapProductUniqueError(err);
      }
    });
  }

  async updateProduct(
    tenantId: string,
    auth: AuthContext,
    productId: string,
    rawInput: unknown,
  ): Promise<ProductResponse> {
    const validId = parseUuidOrThrow(productId, 'معرف الصنف غير صالح');
    const parsed = updateProductSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات تحديث الصنف غير صالحة',
        errors: parsed.error.flatten(),
      });
    }

    const input = parsed.data;

    if (input.imageObjectKey !== undefined && input.imageObjectKey !== null) {
      this.storageService.assertKeyBelongsToTenant(
        tenantId,
        input.imageObjectKey,
        'products',
      );
    }

    return this.databaseService.withTenant(tenantId, async (tx) => {
      const [existing] = await tx
        .select()
        .from(products)
        .where(and(eq(products.tenantId, tenantId), eq(products.id, validId)))
        .limit(1);

      if (!existing) {
        throw new NotFoundException('الصنف غير موجود');
      }

      if (
        input.minorUnitLabel !== undefined &&
        normalizeName(input.minorUnitLabel) !== existing.normalizedMinorUnit &&
        existing.stockQty > 0
      ) {
        throw new BadRequestException(
          'لا يمكن تغيير الوحدة الصغرى لصنف يوجد به رصيد مخزون حالي',
        );
      }

      const mergedMinorUnitLabel =
        input.minorUnitLabel !== undefined
          ? input.minorUnitLabel
          : existing.minorUnitLabel;
      const mergedMajorUnitLabel =
        input.majorUnitLabel !== undefined
          ? input.majorUnitLabel
          : existing.majorUnitLabel;
      const mergedMajorFactor =
        input.majorFactor !== undefined
          ? input.majorFactor
          : existing.majorFactor;
      const mergedMajorSellPrice =
        input.majorSellPrice !== undefined
          ? input.majorSellPrice
          : existing.majorSellPrice;

      validateMergedDualUnit({
        minorUnitLabel: mergedMinorUnitLabel,
        majorUnitLabel: mergedMajorUnitLabel,
        majorFactor: mergedMajorFactor,
        majorSellPrice: mergedMajorSellPrice,
      });

      if (input.categoryId !== undefined && input.categoryId !== null) {
        await this.verifyCategoryBelongsToTenant(
          tx,
          tenantId,
          input.categoryId,
        );
      }

      const unitLabelsToEnsure: string[] = [];
      if (input.minorUnitLabel !== undefined) {
        unitLabelsToEnsure.push(input.minorUnitLabel);
      }
      if (input.majorUnitLabel) {
        unitLabelsToEnsure.push(input.majorUnitLabel);
      }
      if (unitLabelsToEnsure.length > 0) {
        await this.ensureUnitsExist(tx, tenantId, unitLabelsToEnsure);
      }

      const patch: Partial<typeof products.$inferInsert> = {
        updatedAt: new Date(),
      };

      if (input.name !== undefined) {
        patch.name = input.name;
        patch.normalizedName = normalizeName(input.name);
      }
      if (input.categoryId !== undefined) {
        patch.categoryId = input.categoryId;
      }
      if (input.company !== undefined) {
        patch.company = input.company;
      }
      if (input.sku !== undefined) {
        patch.sku = normalizeSku(input.sku);
      }
      if (input.barcode !== undefined) {
        patch.barcode = normalizeBarcode(input.barcode);
      }
      if (input.minorUnitLabel !== undefined) {
        patch.minorUnitLabel = input.minorUnitLabel;
        patch.normalizedMinorUnit = normalizeName(input.minorUnitLabel);
      }
      if (input.majorUnitLabel !== undefined) {
        patch.majorUnitLabel = input.majorUnitLabel;
      }
      if (input.majorFactor !== undefined) {
        patch.majorFactor = input.majorFactor;
      }
      if (input.minorSellPrice !== undefined) {
        patch.minorSellPrice = input.minorSellPrice;
      }
      if (input.majorSellPrice !== undefined) {
        patch.majorSellPrice = input.majorSellPrice;
      }
      if (input.unitCost !== undefined) {
        patch.unitCost = input.unitCost;
      }
      if (input.lowStockThreshold !== undefined) {
        patch.lowStockThreshold = input.lowStockThreshold;
      }
      if (input.imageObjectKey !== undefined) {
        patch.imageObjectKey = input.imageObjectKey;
      }
      if (input.notes !== undefined) {
        patch.notes = input.notes;
      }
      if (input.isActive !== undefined) {
        patch.isActive = input.isActive;
      }

      let updated: ProductRow;
      try {
        const [row] = await tx
          .update(products)
          .set(patch)
          .where(and(eq(products.tenantId, tenantId), eq(products.id, validId)))
          .returning();
        updated = row;
      } catch (err) {
        mapProductUniqueError(err);
      }

      let categoryName: string | null = null;
      if (updated.categoryId) {
        const [cat] = await tx
          .select({ name: categories.name })
          .from(categories)
          .where(
            and(
              eq(categories.tenantId, tenantId),
              eq(categories.id, updated.categoryId),
            ),
          )
          .limit(1);
        categoryName = cat?.name ?? null;
      }

      return this.formatProduct(updated, categoryName, auth);
    });
  }

  async submitOpeningStock(
    tenantId: string,
    rawInput: unknown,
    idempotencyKey?: string,
  ): Promise<OpeningStockResult> {
    const parsed = submitOpeningStockSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات الأرصدة الافتتاحية غير صالحة',
        errors: parsed.error.flatten(),
      });
    }

    const input = parsed.data;
    const seenProductIds = new Set<string>();
    for (const item of input.items) {
      if (seenProductIds.has(item.productId)) {
        throw new BadRequestException(
          'لا يمكن تكرار نفس الصنف في اعتماد الرصيد الافتتاحي',
        );
      }
      seenProductIds.add(item.productId);
    }

    return this.databaseService.withTenant(tenantId, async (tx) => {
      return this.idempotencyService.execute(
        tx,
        {
          tenantId,
          idempotencyKey,
          method: 'POST',
          path: '/catalog/opening-stock',
          payload: input,
        },
        async () => {
          await this.balanceService.lockOpeningStock(tx, tenantId);

          const settings = await this.balanceService.getTenantSettingsOrThrow(
            tx,
            tenantId,
          );
          if (settings.openingStockDone) {
            throw new ConflictException(
              'تم اعتماد الأرصدة الافتتاحية للمخزون مسبقاً ولا يمكن تكرارها',
            );
          }

          const sortedItems = [...input.items].sort((a, b) =>
            a.productId < b.productId ? -1 : a.productId > b.productId ? 1 : 0,
          );
          const productIds = sortedItems.map((item) => item.productId);
          const existingProducts = await tx
            .select({ id: products.id, isActive: products.isActive })
            .from(products)
            .where(
              and(
                eq(products.tenantId, tenantId),
                inArray(products.id, productIds),
              ),
            );

          if (existingProducts.length !== productIds.length) {
            throw new NotFoundException(
              'بعض الأصناف المحددة غير موجودة في المتجر',
            );
          }

          if (existingProducts.some((p) => !p.isActive)) {
            throw new BadRequestException(
              'لا يمكن اعتماد رصيد افتتاحي لصنف معطّل',
            );
          }

          const now = new Date();
          for (const item of sortedItems) {
            const setValues: Record<string, unknown> = {
              openingStockQty: item.baseQty,
              openingUnitCost: item.unitCost,
              stockQty: sql`${products.stockQty} + ${item.baseQty}`,
              updatedAt: now,
            };
            if (item.unitCost > 0) {
              setValues.unitCost = item.unitCost;
            }

            await tx
              .update(products)
              .set(setValues)
              .where(
                and(
                  eq(products.tenantId, tenantId),
                  eq(products.id, item.productId),
                ),
              );
          }

          await tx
            .update(tenantSettings)
            .set({
              openingStockDone: true,
              updatedAt: now,
            })
            .where(eq(tenantSettings.tenantId, tenantId));

          return {
            openingStockDone: true,
            updatedCount: input.items.length,
          };
        },
      );
    });
  }

  private async getTenantPreset(
    tx: TenantTransaction,
    tenantId: string,
  ): Promise<BusinessPreset> {
    const [tenant] = await tx
      .select({ businessPreset: tenants.businessPreset })
      .from(tenants)
      .where(eq(tenants.id, tenantId))
      .limit(1);

    const rawPreset = tenant?.businessPreset;
    if (rawPreset && rawPreset in BUSINESS_PRESET_DEFINITIONS) {
      return rawPreset as BusinessPreset;
    }
    return 'general_retail';
  }

  private async verifyCategoryBelongsToTenant(
    tx: TenantTransaction,
    tenantId: string,
    categoryId: string,
  ): Promise<string> {
    const [category] = await tx
      .select({ id: categories.id, name: categories.name })
      .from(categories)
      .where(
        and(eq(categories.tenantId, tenantId), eq(categories.id, categoryId)),
      )
      .limit(1);

    if (!category) {
      throw new BadRequestException('الفئة المحددة غير موجودة');
    }

    return category.name;
  }

  private async ensureUnitsExist(
    tx: TenantTransaction,
    tenantId: string,
    labels: string[],
  ): Promise<void> {
    const deduped = new Map<string, string>();
    for (const label of labels) {
      const trimmed = label.trim();
      if (!trimmed) continue;
      const normalized = normalizeName(trimmed);
      if (!deduped.has(normalized)) {
        deduped.set(normalized, trimmed);
      }
    }

    if (deduped.size === 0) {
      return;
    }

    await tx
      .insert(units)
      .values(
        Array.from(deduped.entries()).map(([normalizedName, name]) => ({
          tenantId,
          name,
          normalizedName,
        })),
      )
      .onConflictDoNothing({
        target: [units.tenantId, units.normalizedName],
      });
  }

  private formatCategory(row: CategoryRow): CategoryResponse {
    return {
      id: row.id,
      name: row.name,
      sortOrder: row.sortOrder,
      isActive: row.isActive,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private formatUnit(row: UnitRow): UnitResponse {
    return {
      id: row.id,
      name: row.name,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private async formatProduct(
    row: ProductRow,
    categoryName: string | null,
    auth: AuthContext,
  ): Promise<ProductResponse> {
    const canManageCatalog = auth.permissions.has('catalog:manage');
    const imageUrl = await this.storageService.getPresignedUrl(
      row.tenantId,
      row.imageObjectKey,
    );

    return {
      id: row.id,
      categoryId: row.categoryId ?? null,
      categoryName,
      name: row.name,
      company: row.company,
      sku: row.sku ?? null,
      barcode: row.barcode ?? null,
      minorUnitLabel: row.minorUnitLabel,
      majorUnitLabel: row.majorUnitLabel ?? null,
      majorFactor: row.majorFactor ?? null,
      minorSellPrice: parsePgBigInt(row.minorSellPrice),
      majorSellPrice:
        row.majorSellPrice !== null && row.majorSellPrice !== undefined
          ? parsePgBigInt(row.majorSellPrice)
          : null,
      unitCost: canManageCatalog ? parsePgBigInt(row.unitCost) : null,
      openingStockQty: row.openingStockQty,
      openingUnitCost: canManageCatalog
        ? parsePgBigInt(row.openingUnitCost)
        : null,
      stockQty: row.stockQty,
      lowStockThreshold: row.lowStockThreshold,
      isLowStock:
        row.lowStockThreshold > 0 && row.stockQty <= row.lowStockThreshold,
      imageObjectKey: row.imageObjectKey ?? null,
      imageUrl,
      notes: row.notes,
      isActive: row.isActive,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
