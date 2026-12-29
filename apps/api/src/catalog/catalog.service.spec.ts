import { BadRequestException, ConflictException } from '@nestjs/common';
import { resolvePermissions, type UserRole } from '@shelf-sync/shared';
import { describe, expect, it, vi } from 'vitest';
import type { AuthContext } from '../auth/auth.types';
import type { DatabaseService, TenantTransaction } from '../database/database.service';
import type { ProductRow, TenantSettings } from '../database/schema';
import type { BalanceService } from '../domain/balance.service';
import { IdempotencyService } from '../domain/idempotency.service';
import type { StorageService } from '../storage/storage.service';
import { CatalogService } from './catalog.service';

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const PRODUCT_ID_1 = '22222222-2222-4222-8222-222222222222';
const PRODUCT_ID_2 = '33333333-3333-4333-8333-333333333333';
const CATEGORY_ID = '44444444-4444-4444-8444-444444444444';

function makeAuth(role: UserRole): AuthContext {
  return {
    userId: `user_${role}`,
    clerkOrgId: 'org_test',
    role,
    permissions: resolvePermissions(role),
  };
}

function makeProductRow(overrides: Partial<ProductRow> = {}): ProductRow {
  const now = new Date('2026-01-01T00:00:00.000Z');
  return {
    id: PRODUCT_ID_1,
    tenantId: TENANT_ID,
    categoryId: CATEGORY_ID,
    name: 'سلك نحاس 2 مم',
    normalizedName: 'سلك نحاس 2 مم',
    company: 'السويدي',
    sku: 'SWD-2MM',
    barcode: '6221234567890',
    minorUnitLabel: 'متر',
    normalizedMinorUnit: 'متر',
    majorUnitLabel: 'لفة',
    majorFactor: 100,
    minorSellPrice: 1500,
    majorSellPrice: 145000,
    unitCost: 1100,
    openingStockQty: 200,
    openingUnitCost: 1050,
    stockQty: 200,
    lowStockThreshold: 50,
    imageObjectKey: `tenants/${TENANT_ID}/products/wire.png`,
    notes: '',
    isActive: true,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeSettings(overrides: Partial<TenantSettings> = {}): TenantSettings {
  return {
    tenantId: TENANT_ID,
    shopName: 'متجر التجربة',
    shopAddress: '',
    shopPhone: '',
    logoObjectKey: null,
    timezone: 'Africa/Cairo',
    currencyCode: 'EGP',
    currencyLabel: 'ج.م',
    taxEnabled: false,
    taxRateBps: 0,
    cardSafeEnabled: false,
    openingCashBalance: 0,
    openingWalletBalance: 0,
    openingCardBalance: 0,
    openingStockDone: false,
    nextInvoiceSerial: 1,
    nextPurchaseSerial: 1,
    nextSaleReturnSerial: 1,
    nextPurchaseReturnSerial: 1,
    printFormat: 'a4',
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

function createSelectChain(result: unknown) {
  const chain: Record<string, unknown> = {
    from: vi.fn(() => chain),
    leftJoin: vi.fn(() => chain),
    where: vi.fn(() => chain),
    orderBy: vi.fn(async () => result),
    limit: vi.fn(async () => result),
    then: (resolve: (val: unknown) => void, reject?: (err: unknown) => void) =>
      Promise.resolve(result).then(resolve, reject),
  };
  return chain;
}

function createMockDeps(tx: TenantTransaction) {
  const databaseService = {
    withTenant: vi.fn(
      async (
        _tenantId: string,
        fn: (txArg: TenantTransaction) => Promise<unknown>,
      ) => fn(tx),
    ),
  } as unknown as DatabaseService;

  const balanceService = {
    lockOpeningStock: vi.fn(async () => undefined),
    getTenantSettingsOrThrow: vi.fn(async () => makeSettings()),
  } as unknown as BalanceService;

  const idempotencyService = new IdempotencyService();

  const storageService = {
    assertKeyBelongsToTenant: vi.fn(),
    getPresignedUrl: vi.fn(async (_tenantId: string, key: string | null) =>
      key ? `https://signed.example/${key}` : null,
    ),
  } as unknown as StorageService;

  const service = new CatalogService(
    databaseService,
    balanceService,
    idempotencyService,
    storageService,
  );

  return {
    service,
    databaseService,
    balanceService,
    idempotencyService,
    storageService,
  };
}

describe('CatalogService', () => {
  describe('cost redaction by RBAC permissions', () => {
    it('redacts unitCost and openingUnitCost to null for cashier and preserves them for manager and owner in listProducts', async () => {
      const product = makeProductRow({
        unitCost: 1100,
        openingUnitCost: 1050,
        stockQty: 40,
        lowStockThreshold: 50,
      });

      const tx = {
        select: vi.fn(() =>
          createSelectChain([{ product, categoryName: 'أسلاك وكابلات' }]),
        ),
      } as unknown as TenantTransaction;

      const { service } = createMockDeps(tx);

      const cashierItems = await service.listProducts(
        TENANT_ID,
        makeAuth('cashier'),
      );
      expect(cashierItems).toHaveLength(1);
      expect(cashierItems[0].unitCost).toBeNull();
      expect(cashierItems[0].openingUnitCost).toBeNull();
      expect(cashierItems[0].minorSellPrice).toBe(1500);
      expect(cashierItems[0].majorSellPrice).toBe(145000);
      expect(cashierItems[0].isLowStock).toBe(true);
      expect(cashierItems[0].imageUrl).toBe(
        `https://signed.example/tenants/${TENANT_ID}/products/wire.png`,
      );

      const managerItems = await service.listProducts(
        TENANT_ID,
        makeAuth('manager'),
      );
      expect(managerItems[0].unitCost).toBe(1100);
      expect(managerItems[0].openingUnitCost).toBe(1050);

      const ownerItems = await service.listProducts(
        TENANT_ID,
        makeAuth('owner'),
      );
      expect(ownerItems[0].unitCost).toBe(1100);
      expect(ownerItems[0].openingUnitCost).toBe(1050);
    });

    it('redacts unitCost and openingUnitCost to null for cashier in lookupProductByCode', async () => {
      const product = makeProductRow({ unitCost: 2500, openingUnitCost: 2400 });

      const tx = {
        select: vi.fn(() =>
          createSelectChain([{ product, categoryName: 'أسلاك وكابلات' }]),
        ),
      } as unknown as TenantTransaction;

      const { service } = createMockDeps(tx);

      const cashierResult = await service.lookupProductByCode(
        TENANT_ID,
        makeAuth('cashier'),
        '٦٢٢١٢٣٤٥٦٧٨٩٠',
      );
      expect(cashierResult.unitCost).toBeNull();
      expect(cashierResult.openingUnitCost).toBeNull();

      const managerResult = await service.lookupProductByCode(
        TENANT_ID,
        makeAuth('manager'),
        'SWD-2MM',
      );
      expect(managerResult.unitCost).toBe(2500);
      expect(managerResult.openingUnitCost).toBe(2400);
    });
  });

  describe('dual-unit and invalid payload rejection', () => {
    it('rejects invalid createProduct payloads before hitting the database', async () => {
      const tx = {
        select: vi.fn(),
        insert: vi.fn(),
      } as unknown as TenantTransaction;

      const { service, databaseService } = createMockDeps(tx);
      const manager = makeAuth('manager');

      // majorUnitLabel without majorFactor
      await expect(
        service.createProduct(TENANT_ID, manager, {
          name: 'مسحوق غسيل',
          minorUnitLabel: 'كيس',
          majorUnitLabel: 'كرتونة',
          minorSellPrice: 500,
        }),
      ).rejects.toThrow(BadRequestException);

      // majorFactor < 2
      await expect(
        service.createProduct(TENANT_ID, manager, {
          name: 'مسحوق غسيل',
          minorUnitLabel: 'كيس',
          majorUnitLabel: 'كرتونة',
          majorFactor: 1,
          minorSellPrice: 500,
        }),
      ).rejects.toThrow(BadRequestException);

      // majorUnitLabel equal to minorUnitLabel after Arabic normalization
      await expect(
        service.createProduct(TENANT_ID, manager, {
          name: 'منتج',
          minorUnitLabel: 'علبة',
          majorUnitLabel: 'علبه',
          majorFactor: 12,
          minorSellPrice: 500,
        }),
      ).rejects.toThrow(BadRequestException);

      // majorSellPrice without majorUnitLabel
      await expect(
        service.createProduct(TENANT_ID, manager, {
          name: 'منتج',
          minorUnitLabel: 'قطعة',
          minorSellPrice: 500,
          majorSellPrice: 5000,
        }),
      ).rejects.toThrow(BadRequestException);

      // negative price
      await expect(
        service.createProduct(TENANT_ID, manager, {
          name: 'منتج',
          minorUnitLabel: 'قطعة',
          minorSellPrice: -10,
        }),
      ).rejects.toThrow(BadRequestException);

      expect(databaseService.withTenant).not.toHaveBeenCalled();
    });

    it('rejects partial updateProduct that produces an invalid merged dual-unit state', async () => {
      const existing = makeProductRow({
        minorUnitLabel: 'متر',
        majorUnitLabel: 'لفة',
        majorFactor: 100,
        majorSellPrice: 145000,
      });

      const updateSpy = vi.fn();
      const tx = {
        select: vi.fn(() => createSelectChain([existing])),
        update: updateSpy,
      } as unknown as TenantTransaction;

      const { service } = createMockDeps(tx);
      const manager = makeAuth('manager');

      // Clearing majorUnitLabel without clearing majorFactor / majorSellPrice
      await expect(
        service.updateProduct(TENANT_ID, manager, PRODUCT_ID_1, {
          majorUnitLabel: null,
        }),
      ).rejects.toThrow(BadRequestException);

      // Changing minorUnitLabel to match existing majorUnitLabel
      await expect(
        service.updateProduct(TENANT_ID, manager, PRODUCT_ID_1, {
          minorUnitLabel: 'لفه',
        }),
      ).rejects.toThrow(BadRequestException);

      expect(updateSpy).not.toHaveBeenCalled();
    });
  });

  describe('opening stock submission', () => {
    it('rejects duplicate productId entries in the same submission', async () => {
      const tx = {} as TenantTransaction;
      const { service, databaseService } = createMockDeps(tx);

      await expect(
        service.submitOpeningStock(TENANT_ID, {
          items: [
            { productId: PRODUCT_ID_1, baseQty: 10, unitCost: 500 },
            { productId: PRODUCT_ID_1, baseQty: 20, unitCost: 600 },
          ],
        }),
      ).rejects.toThrow(BadRequestException);

      expect(databaseService.withTenant).not.toHaveBeenCalled();
    });

    it('throws ConflictException when openingStockDone is already true', async () => {
      const tx = {
        execute: vi.fn(async () => ({ rows: [] })),
        select: vi.fn(() => createSelectChain([])),
      } as unknown as TenantTransaction;

      const { service, balanceService } = createMockDeps(tx);
      vi.mocked(balanceService.getTenantSettingsOrThrow).mockResolvedValueOnce(
        makeSettings({ openingStockDone: true }),
      );

      await expect(
        service.submitOpeningStock(TENANT_ID, {
          items: [{ productId: PRODUCT_ID_1, baseQty: 10, unitCost: 500 }],
        }),
      ).rejects.toThrow(ConflictException);

      expect(balanceService.lockOpeningStock).toHaveBeenCalledWith(
        tx,
        TENANT_ID,
      );
    });

    it('updates products and marks openingStockDone = true on valid first submission', async () => {
      const updateSetCalls: Array<Record<string, unknown>> = [];
      const tx = {
        execute: vi.fn(async () => ({ rows: [] })),
        select: vi
          .fn()
          .mockReturnValueOnce(createSelectChain([]))
          .mockReturnValueOnce(
            createSelectChain([
              { id: PRODUCT_ID_1, isActive: true },
              { id: PRODUCT_ID_2, isActive: true },
            ]),
          ),
        update: vi.fn(() => ({
          set: vi.fn((values: Record<string, unknown>) => {
            updateSetCalls.push(values);
            return {
              where: vi.fn(async () => undefined),
            };
          }),
        })),
        insert: vi.fn(() => ({
          values: vi.fn(async () => undefined),
        })),
      } as unknown as TenantTransaction;

      const { service, balanceService } = createMockDeps(tx);

      const result = await service.submitOpeningStock(
        TENANT_ID,
        {
          items: [
            { productId: PRODUCT_ID_1, baseQty: 50, unitCost: 1200 },
            { productId: PRODUCT_ID_2, baseQty: 0, unitCost: 0 },
          ],
        },
        'idem-opening-1',
      );

      expect(result).toEqual({
        openingStockDone: true,
        updatedCount: 2,
      });
      expect(balanceService.lockOpeningStock).toHaveBeenCalledWith(
        tx,
        TENANT_ID,
      );
      expect(updateSetCalls).toHaveLength(3);
      expect(updateSetCalls[0]).toMatchObject({
        openingStockQty: 50,
        openingUnitCost: 1200,
        unitCost: 1200,
      });
      expect(updateSetCalls[1]).toMatchObject({
        openingStockQty: 0,
        openingUnitCost: 0,
      });
      expect(updateSetCalls[1]).not.toHaveProperty('unitCost');
      expect(updateSetCalls[2]).toMatchObject({
        openingStockDone: true,
      });
    });
  });
});
