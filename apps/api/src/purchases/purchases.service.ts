import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type CancelRecordInput,
  cancelRecordSchema,
  computeBaseUnitCost,
  type CreatePurchaseInput,
  createPurchaseSchema,
  isValidDateInput,
  type PaymentStatusFilter,
  type PurchaseDetailResponse,
  type PurchaseItemResponse,
  type PurchaseResponse,
  type PurchaseReturnResponse,
  type SafeType,
  type UnitType,
} from '@shelf-sync/shared';
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  isNull,
  lte,
  or,
  sql,
} from 'drizzle-orm';
import type { AuthContext } from '../auth/auth.types';
import {
  DatabaseService,
  type TenantTransaction,
} from '../database/database.service';
import { parsePgBigInt } from '../database/pg-helpers';
import {
  type ProductRow,
  products,
  type PurchaseItemRow,
  type PurchaseReturnItemRow,
  type PurchaseReturnRow,
  type PurchaseRow,
  purchaseItems,
  purchaseReturnItems,
  purchaseReturns,
  purchases,
  suppliers,
  tenantSettings,
} from '../database/schema';
import { BalanceService } from '../domain/balance.service';
import { IdempotencyService } from '../domain/idempotency.service';

export interface ListPurchasesFilters {
  search?: string;
  supplierId?: string;
  fromDate?: string;
  toDate?: string;
  paymentStatus?: PaymentStatusFilter;
  includeCancelled?: boolean;
}

function formatPurchaseRow(row: PurchaseRow): PurchaseResponse {
  return {
    id: row.id,
    purchaseNo: row.purchaseNo,
    supplierInvoiceRef: row.supplierInvoiceRef,
    supplierId: row.supplierId,
    supplierNameSnapshot: row.supplierNameSnapshot,
    date: row.date,
    subtotal: parsePgBigInt(row.subtotal),
    discountAmount: parsePgBigInt(row.discountAmount),
    total: parsePgBigInt(row.total),
    paidCash: parsePgBigInt(row.paidCash),
    paidWallet: parsePgBigInt(row.paidWallet),
    paidCard: parsePgBigInt(row.paidCard),
    paidTotal: parsePgBigInt(row.paidTotal),
    remainingAmount: parsePgBigInt(row.remainingAmount),
    notes: row.notes,
    createdByUserId: row.createdByUserId,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    cancelReason: row.cancelReason ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function formatPurchaseItemRow(
  row: PurchaseItemRow,
  returnedQty: number,
): PurchaseItemResponse {
  return {
    id: row.id,
    purchaseId: row.purchaseId,
    productId: row.productId,
    productNameSnapshot: row.productNameSnapshot,
    productCompanySnapshot: row.productCompanySnapshot,
    unitType: row.unitType as UnitType,
    unitLabelSnapshot: row.unitLabelSnapshot,
    unitFactor: row.unitFactor,
    qty: row.qty,
    baseQty: row.baseQty,
    unitCost: parsePgBigInt(row.unitCost),
    baseUnitCost: parsePgBigInt(row.baseUnitCost),
    lineTotal: parsePgBigInt(row.lineTotal),
    returnedQty,
    remainingReturnableQty: Math.max(0, row.qty - returnedQty),
  };
}

function formatPurchaseReturnHeader(
  row: PurchaseReturnRow,
  purchaseNo: string | null,
  items: PurchaseReturnItemRow[],
): PurchaseReturnResponse {
  return {
    id: row.id,
    returnNo: row.returnNo,
    mode: row.mode as 'invoice' | 'account',
    purchaseId: row.purchaseId ?? null,
    purchaseNo,
    supplierId: row.supplierId,
    supplierNameSnapshot: row.supplierNameSnapshot,
    date: row.date,
    itemsSubtotal: parsePgBigInt(row.itemsSubtotal),
    discountShare: parsePgBigInt(row.discountShare),
    totalRefund: parsePgBigInt(row.totalRefund),
    creditApplied: parsePgBigInt(row.creditApplied),
    cashRefund: parsePgBigInt(row.cashRefund),
    refundSafeType: (row.refundSafeType as SafeType | null) ?? null,
    notes: row.notes,
    createdByUserId: row.createdByUserId,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    cancelReason: row.cancelReason ?? null,
    createdAt: row.createdAt.toISOString(),
    items: items.map((item) => ({
      id: item.id,
      purchaseReturnId: item.purchaseReturnId,
      purchaseItemId: item.purchaseItemId ?? null,
      productId: item.productId,
      productNameSnapshot: item.productNameSnapshot,
      unitType: item.unitType as UnitType,
      unitLabelSnapshot: item.unitLabelSnapshot,
      unitFactor: item.unitFactor,
      qty: item.qty,
      baseQty: item.baseQty,
      unitCost: parsePgBigInt(item.unitCost),
      lineTotal: parsePgBigInt(item.lineTotal),
    })),
  };
}

@Injectable()
export class PurchasesService {
  constructor(
    @Inject(DatabaseService) private readonly databaseService: DatabaseService,
    @Inject(BalanceService) private readonly balanceService: BalanceService,
    @Inject(IdempotencyService)
    private readonly idempotencyService: IdempotencyService,
  ) {}

  async listPurchases(
    tenantId: string,
    filters: ListPurchasesFilters = {},
  ): Promise<PurchaseResponse[]> {
    return this.databaseService.withTenant(tenantId, async (tx) => {
      const conditions = [eq(purchases.tenantId, tenantId)];

      if (!filters.includeCancelled) {
        conditions.push(isNull(purchases.cancelledAt));
      }
      if (filters.supplierId) {
        conditions.push(eq(purchases.supplierId, filters.supplierId));
      }
      if (filters.fromDate) {
        if (!isValidDateInput(filters.fromDate)) {
          throw new BadRequestException('تاريخ البداية غير صالح');
        }
        conditions.push(gte(purchases.date, filters.fromDate));
      }
      if (filters.toDate) {
        if (!isValidDateInput(filters.toDate)) {
          throw new BadRequestException('تاريخ النهاية غير صالح');
        }
        conditions.push(lte(purchases.date, filters.toDate));
      }
      if (filters.paymentStatus === 'paid') {
        conditions.push(eq(purchases.remainingAmount, 0));
      } else if (filters.paymentStatus === 'partial') {
        conditions.push(gt(purchases.paidTotal, 0));
        conditions.push(gt(purchases.remainingAmount, 0));
      } else if (filters.paymentStatus === 'credit') {
        conditions.push(eq(purchases.paidTotal, 0));
        conditions.push(gt(purchases.remainingAmount, 0));
      }

      const trimmedSearch = filters.search?.trim();
      if (trimmedSearch) {
        conditions.push(
          or(
            ilike(purchases.purchaseNo, `%${trimmedSearch}%`),
            ilike(purchases.supplierInvoiceRef, `%${trimmedSearch}%`),
            ilike(purchases.supplierNameSnapshot, `%${trimmedSearch}%`),
            ilike(purchases.notes, `%${trimmedSearch}%`),
          )!,
        );
      }

      const rows = await tx
        .select()
        .from(purchases)
        .where(and(...conditions))
        .orderBy(desc(purchases.date), desc(purchases.createdAt))
        .limit(200);

      return rows.map(formatPurchaseRow);
    });
  }

  async getPurchaseById(
    tenantId: string,
    purchaseId: string,
  ): Promise<PurchaseDetailResponse> {
    return this.databaseService.withTenant(tenantId, async (tx) =>
      this.loadPurchaseDetail(tx, tenantId, purchaseId),
    );
  }

  async createPurchase(
    tenantId: string,
    rawInput: unknown,
    auth: AuthContext,
    idempotencyKey?: string,
  ): Promise<PurchaseDetailResponse> {
    const parsed = createPurchaseSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات فاتورة المشتريات غير صالحة',
        errors: parsed.error.flatten(),
      });
    }

    const input: CreatePurchaseInput = parsed.data;

    return this.databaseService.withTenant(tenantId, async (tx) =>
      this.idempotencyService.execute(
        tx,
        {
          tenantId,
          idempotencyKey,
          method: 'POST',
          path: '/purchases',
          payload: input,
          statusCode: 201,
        },
        async () => {
          // Canonical lock order: safes -> supplier
          await this.balanceService.lockSafes(tx, tenantId);
          await this.balanceService.lockSupplier(
            tx,
            tenantId,
            input.supplierId,
          );

          const settings = await this.balanceService.getTenantSettingsOrThrow(
            tx,
            tenantId,
          );
          this.balanceService.assertDateNotFuture(
            input.date,
            settings.timezone,
          );
          if (input.paidCard > 0) {
            this.balanceService.assertSafeEnabled('card', settings);
          }

          const [supplier] = await tx
            .select()
            .from(suppliers)
            .where(
              and(
                eq(suppliers.tenantId, tenantId),
                eq(suppliers.id, input.supplierId),
              ),
            )
            .limit(1);

          if (!supplier || !supplier.isActive) {
            throw new BadRequestException('المورد غير موجود أو معطّل');
          }

          const uniqueProductIds = Array.from(
            new Set(input.items.map((item) => item.productId)),
          ).sort();

          const productRows = await tx
            .select()
            .from(products)
            .where(
              and(
                eq(products.tenantId, tenantId),
                inArray(products.id, uniqueProductIds),
              ),
            );

          const productMap = new Map<string, ProductRow>();
          for (const row of productRows) {
            productMap.set(row.id, row);
          }

          const stockIncrementByProduct = new Map<string, number>();
          const lastBaseCostByProduct = new Map<string, number>();
          let subtotal = 0;

          const preparedItems: Array<{
            productId: string;
            productNameSnapshot: string;
            productCompanySnapshot: string;
            unitType: UnitType;
            unitLabelSnapshot: string;
            unitFactor: number;
            qty: number;
            baseQty: number;
            unitCost: number;
            baseUnitCost: number;
            lineTotal: number;
          }> = [];

          for (const line of input.items) {
            const product = productMap.get(line.productId);
            if (!product || !product.isActive) {
              throw new BadRequestException(
                'أحد الأصناف المختارة غير موجود أو معطّل',
              );
            }

            let unitFactor = 1;
            let unitLabelSnapshot = product.minorUnitLabel;
            if (line.unitType === 'major') {
              if (
                !product.majorUnitLabel ||
                !product.majorFactor ||
                product.majorFactor < 2
              ) {
                throw new BadRequestException(
                  `الصنف "${product.name}" لا يدعم الوحدة الكبرى`,
                );
              }
              unitFactor = product.majorFactor;
              unitLabelSnapshot = product.majorUnitLabel;
            }

            const baseQty = line.qty * unitFactor;
            const lineTotal = line.qty * line.unitCost;
            const baseUnitCost = computeBaseUnitCost(line.unitCost, unitFactor);

            if (
              !Number.isSafeInteger(baseQty) ||
              !Number.isSafeInteger(lineTotal)
            ) {
              throw new BadRequestException('قيمة البند تتجاوز الحد الآمن');
            }

            subtotal += lineTotal;
            if (!Number.isSafeInteger(subtotal)) {
              throw new BadRequestException('إجمالي الفاتورة يتجاوز الحد الآمن');
            }

            stockIncrementByProduct.set(
              product.id,
              (stockIncrementByProduct.get(product.id) ?? 0) + baseQty,
            );
            if (baseUnitCost > 0) {
              lastBaseCostByProduct.set(product.id, baseUnitCost);
            }

            preparedItems.push({
              productId: product.id,
              productNameSnapshot: product.name,
              productCompanySnapshot: product.company,
              unitType: line.unitType,
              unitLabelSnapshot,
              unitFactor,
              qty: line.qty,
              baseQty,
              unitCost: line.unitCost,
              baseUnitCost,
              lineTotal,
            });
          }

          if (subtotal <= 0) {
            throw new BadRequestException(
              'يجب أن يكون إجمالي الفاتورة أكبر من صفر',
            );
          }

          if (input.discountAmount > subtotal) {
            throw new BadRequestException(
              'قيمة الخصم لا يمكن أن تتجاوز المجموع الفرعي',
            );
          }

          const total = subtotal - input.discountAmount;
          const paidTotal = input.paidCash + input.paidWallet + input.paidCard;
          if (paidTotal > total) {
            throw new BadRequestException(
              'إجمالي المدفوع يتجاوز قيمة فاتورة المشتريات',
            );
          }
          const remainingAmount = total - paidTotal;

          if (paidTotal > 0) {
            const safeBalances = await this.balanceService.computeSafeBalances(
              tx,
              tenantId,
            );
            if (safeBalances.cash < input.paidCash) {
              throw new BadRequestException(
                'رصيد خزنة الكاش غير كافٍ لسداد المبلغ المدفوع',
              );
            }
            if (safeBalances.wallet < input.paidWallet) {
              throw new BadRequestException(
                'رصيد المحافظ الإلكترونية غير كافٍ لسداد المبلغ المدفوع',
              );
            }
            if (safeBalances.card < input.paidCard) {
              throw new BadRequestException(
                'رصيد خزنة البطاقات غير كافٍ لسداد المبلغ المدفوع',
              );
            }
          }

          // Increment stock & update last purchase cost per product (sorted by productId)
          for (const productId of uniqueProductIds) {
            const qtyToAdd = stockIncrementByProduct.get(productId) ?? 0;
            const latestCost = lastBaseCostByProduct.get(productId);

            await tx
              .update(products)
              .set({
                stockQty: sql`${products.stockQty} + ${qtyToAdd}`,
                ...(latestCost !== undefined && latestCost > 0
                  ? { unitCost: latestCost }
                  : {}),
                updatedAt: new Date(),
              })
              .where(
                and(eq(products.tenantId, tenantId), eq(products.id, productId)),
              );
          }

          // Atomic serial allocation
          const [serialRow] = await tx
            .update(tenantSettings)
            .set({
              nextPurchaseSerial: sql`${tenantSettings.nextPurchaseSerial} + 1`,
              updatedAt: new Date(),
            })
            .where(eq(tenantSettings.tenantId, tenantId))
            .returning({ nextSerial: tenantSettings.nextPurchaseSerial });

          const allocatedSerial = (serialRow?.nextSerial ?? 2) - 1;
          const purchaseNo = `PUR-${String(allocatedSerial).padStart(6, '0')}`;

          const [insertedPurchase] = await tx
            .insert(purchases)
            .values({
              tenantId,
              purchaseNo,
              supplierInvoiceRef: input.supplierInvoiceRef,
              supplierId: input.supplierId,
              supplierNameSnapshot: supplier.name,
              date: input.date,
              subtotal,
              discountAmount: input.discountAmount,
              total,
              paidCash: input.paidCash,
              paidWallet: input.paidWallet,
              paidCard: input.paidCard,
              paidTotal,
              remainingAmount,
              notes: input.notes,
              createdByUserId: auth.userId,
            })
            .returning();

          const insertedItems = await tx
            .insert(purchaseItems)
            .values(
              preparedItems.map((item) => ({
                tenantId,
                purchaseId: insertedPurchase.id,
                ...item,
              })),
            )
            .returning();

          return {
            ...formatPurchaseRow(insertedPurchase),
            items: insertedItems.map((item) => formatPurchaseItemRow(item, 0)),
            returns: [],
          };
        },
      ),
    );
  }

  async cancelPurchase(
    tenantId: string,
    purchaseId: string,
    rawInput: unknown,
    auth: AuthContext,
  ): Promise<PurchaseDetailResponse> {
    const parsed = cancelRecordSchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات إلغاء فاتورة المشتريات غير صالحة',
        errors: parsed.error.flatten(),
      });
    }

    const input: CancelRecordInput = parsed.data;

    return this.databaseService.withTenant(tenantId, async (tx) => {
      const [purchaseMeta] = await tx
        .select({ id: purchases.id, supplierId: purchases.supplierId })
        .from(purchases)
        .where(
          and(eq(purchases.tenantId, tenantId), eq(purchases.id, purchaseId)),
        )
        .limit(1);

      if (!purchaseMeta) {
        throw new NotFoundException('فاتورة المشتريات غير موجودة');
      }

      // Canonical lock order: safes -> supplier -> purchase
      await this.balanceService.lockSafes(tx, tenantId);
      await this.balanceService.lockSupplier(
        tx,
        tenantId,
        purchaseMeta.supplierId,
      );
      await this.balanceService.lockPurchase(tx, tenantId, purchaseId);

      const [purchase] = await tx
        .select()
        .from(purchases)
        .where(
          and(eq(purchases.tenantId, tenantId), eq(purchases.id, purchaseId)),
        )
        .limit(1);

      if (!purchase) {
        throw new NotFoundException('فاتورة المشتريات غير موجودة');
      }
      if (purchase.cancelledAt !== null) {
        throw new BadRequestException('تم إلغاء هذه الفاتورة مسبقاً');
      }

      if (parsePgBigInt(purchase.paidCard) > 0) {
        const settings = await this.balanceService.getTenantSettingsOrThrow(
          tx,
          tenantId,
        );
        this.balanceService.assertSafeEnabled('card', settings);
      }

      const activeReturns = await tx
        .select({ id: purchaseReturns.id })
        .from(purchaseReturns)
        .where(
          and(
            eq(purchaseReturns.tenantId, tenantId),
            eq(purchaseReturns.purchaseId, purchaseId),
            isNull(purchaseReturns.cancelledAt),
          ),
        )
        .limit(1);

      if (activeReturns.length > 0) {
        throw new BadRequestException(
          'لا يمكن إلغاء الفاتورة لوجود مرتجعات توريد مرتبطة بها؛ ألغِ المرتجعات أولاً',
        );
      }

      const remainingAmount = parsePgBigInt(purchase.remainingAmount);
      if (remainingAmount > 0) {
        const supplierBalance = await this.balanceService.computeSupplierBalance(
          tx,
          tenantId,
          purchase.supplierId,
        );
        if (supplierBalance < remainingAmount) {
          throw new BadRequestException(
            'لا يمكن إلغاء الفاتورة لأنه تم سداد جزء من مستحقاتها للمورد؛ ألغِ السداد أولاً',
          );
        }
      }

      const items = await tx
        .select()
        .from(purchaseItems)
        .where(
          and(
            eq(purchaseItems.tenantId, tenantId),
            eq(purchaseItems.purchaseId, purchaseId),
          ),
        );

      const deductByProduct = new Map<string, number>();
      const nameByProduct = new Map<string, string>();
      for (const item of items) {
        deductByProduct.set(
          item.productId,
          (deductByProduct.get(item.productId) ?? 0) + item.baseQty,
        );
        nameByProduct.set(item.productId, item.productNameSnapshot);
      }

      for (const productId of Array.from(deductByProduct.keys()).sort()) {
        const qtyToDeduct = deductByProduct.get(productId) ?? 0;
        const updated = await tx
          .update(products)
          .set({
            stockQty: sql`${products.stockQty} - ${qtyToDeduct}`,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(products.tenantId, tenantId),
              eq(products.id, productId),
              gte(products.stockQty, qtyToDeduct),
            ),
          )
          .returning({ id: products.id });

        if (updated.length === 0) {
          const name = nameByProduct.get(productId) ?? '';
          throw new BadRequestException(
            `لا يمكن إلغاء فاتورة المشتريات لأن جزءاً من مخزون الصنف "${name}" قد تم بيعه أو إرجاعه بالفعل`,
          );
        }
      }

      await tx
        .update(purchases)
        .set({
          cancelledAt: new Date(),
          cancelledByUserId: auth.userId,
          cancelReason: input.reason || null,
        })
        .where(
          and(eq(purchases.tenantId, tenantId), eq(purchases.id, purchaseId)),
        );

      // Recompute product unitCost from the latest remaining active purchase line (fallback: openingUnitCost)
      for (const productId of Array.from(deductByProduct.keys()).sort()) {
        await tx.execute(sql`
          UPDATE products p
          SET
            unit_cost = COALESCE(
              (
                SELECT pi.base_unit_cost
                FROM purchase_items pi
                INNER JOIN purchases hdr ON hdr.id = pi.purchase_id
                WHERE pi.tenant_id = ${tenantId}
                  AND hdr.tenant_id = ${tenantId}
                  AND pi.product_id = p.id
                  AND hdr.cancelled_at IS NULL
                  AND pi.base_unit_cost > 0
                ORDER BY hdr.date DESC, hdr.created_at DESC, pi.id DESC
                LIMIT 1
              ),
              p.opening_unit_cost
            ),
            updated_at = NOW()
          WHERE p.tenant_id = ${tenantId} AND p.id = ${productId}
        `);
      }

      return this.loadPurchaseDetail(tx, tenantId, purchaseId);
    });
  }

  private async loadPurchaseDetail(
    tx: TenantTransaction,
    tenantId: string,
    purchaseId: string,
  ): Promise<PurchaseDetailResponse> {
    const [purchase] = await tx
      .select()
      .from(purchases)
      .where(and(eq(purchases.tenantId, tenantId), eq(purchases.id, purchaseId)))
      .limit(1);

    if (!purchase) {
      throw new NotFoundException('فاتورة المشتريات غير موجودة');
    }

    const items = await tx
      .select()
      .from(purchaseItems)
      .where(
        and(
          eq(purchaseItems.tenantId, tenantId),
          eq(purchaseItems.purchaseId, purchaseId),
        ),
      )
      .orderBy(asc(purchaseItems.id));
    const linkedReturns = await tx
      .select()
      .from(purchaseReturns)
      .where(
        and(
          eq(purchaseReturns.tenantId, tenantId),
          eq(purchaseReturns.purchaseId, purchaseId),
        ),
      )
      .orderBy(desc(purchaseReturns.date), desc(purchaseReturns.createdAt));

    const returnIds = linkedReturns.map((r) => r.id);
    const returnItems =
      returnIds.length > 0
        ? await tx
            .select()
            .from(purchaseReturnItems)
            .where(
              and(
                eq(purchaseReturnItems.tenantId, tenantId),
                inArray(purchaseReturnItems.purchaseReturnId, returnIds),
              ),
            )
        : [];

    const activeReturnIds = new Set(
      linkedReturns.filter((r) => r.cancelledAt === null).map((r) => r.id),
    );
    const returnedQtyByPurchaseItem = new Map<string, number>();
    const itemsByReturnId = new Map<string, PurchaseReturnItemRow[]>();

    for (const ri of returnItems) {
      const list = itemsByReturnId.get(ri.purchaseReturnId) ?? [];
      list.push(ri);
      itemsByReturnId.set(ri.purchaseReturnId, list);

      if (ri.purchaseItemId && activeReturnIds.has(ri.purchaseReturnId)) {
        returnedQtyByPurchaseItem.set(
          ri.purchaseItemId,
          (returnedQtyByPurchaseItem.get(ri.purchaseItemId) ?? 0) + ri.qty,
        );
      }
    }

    return {
      ...formatPurchaseRow(purchase),
      items: items.map((item) =>
        formatPurchaseItemRow(
          item,
          returnedQtyByPurchaseItem.get(item.id) ?? 0,
        ),
      ),
      returns: linkedReturns.map((ret) =>
        formatPurchaseReturnHeader(
          ret,
          purchase.purchaseNo,
          itemsByReturnId.get(ret.id) ?? [],
        ),
      ),
    };
  }
}
