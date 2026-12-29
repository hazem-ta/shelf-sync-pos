import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type CancelRecordInput,
  cancelRecordSchema,
  computeProportionalShare,
  computeTaxAmount,
  type CreatePurchaseReturnInput,
  createPurchaseReturnSchema,
  type CreateSaleReturnInput,
  createSaleReturnSchema,
  isValidDateInput,
  type PurchaseReturnResponse,
  type SaleReturnResponse,
  type SafeType,
  type UnitType,
} from '@shelf-sync/shared';
import {
  and,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lte,
  sql,
} from 'drizzle-orm';
import type { AuthContext } from '../auth/auth.types';
import { DatabaseService } from '../database/database.service';
import { parsePgBigInt } from '../database/pg-helpers';
import {
  customers,
  type ProductRow,
  products,
  type PurchaseItemRow,
  type PurchaseReturnItemRow,
  type PurchaseReturnRow,
  purchaseItems,
  purchaseReturnItems,
  purchaseReturns,
  purchases,
  type SaleItemRow,
  type SaleReturnItemRow,
  type SaleReturnRow,
  saleItems,
  saleReturnItems,
  saleReturns,
  sales,
  suppliers,
  tenantSettings,
} from '../database/schema';
import { BalanceService, safeLabelAr } from '../domain/balance.service';
import { IdempotencyService } from '../domain/idempotency.service';

export interface ListReturnsFilters {
  fromDate?: string;
  toDate?: string;
  partyId?: string;
  includeCancelled?: boolean;
}

function formatSaleReturn(
  row: SaleReturnRow,
  saleInvoiceNo: string | null,
  items: SaleReturnItemRow[],
  showCost: boolean,
): SaleReturnResponse {
  return {
    id: row.id,
    returnNo: row.returnNo,
    mode: row.mode as 'invoice' | 'account',
    saleId: row.saleId ?? null,
    saleInvoiceNo,
    customerId: row.customerId ?? null,
    customerNameSnapshot: row.customerNameSnapshot,
    date: row.date,
    itemsSubtotal: parsePgBigInt(row.itemsSubtotal),
    discountShare: parsePgBigInt(row.discountShare),
    netSubtotal: parsePgBigInt(row.netSubtotal),
    taxShare: parsePgBigInt(row.taxShare),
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
      saleReturnId: item.saleReturnId,
      saleItemId: item.saleItemId ?? null,
      productId: item.productId,
      productNameSnapshot: item.productNameSnapshot,
      unitType: item.unitType as UnitType,
      unitLabelSnapshot: item.unitLabelSnapshot,
      unitFactor: item.unitFactor,
      qty: item.qty,
      baseQty: item.baseQty,
      unitPrice: parsePgBigInt(item.unitPrice),
      lineTotal: parsePgBigInt(item.lineTotal),
      unitCostSnapshot: showCost ? parsePgBigInt(item.unitCostSnapshot) : null,
    })),
  };
}

function formatPurchaseReturn(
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

function canViewCost(auth: AuthContext): boolean {
  return (
    auth.permissions.has('catalog:manage') ||
    auth.permissions.has('reports:profit')
  );
}

@Injectable()
export class ReturnsService {
  constructor(
    @Inject(DatabaseService) private readonly databaseService: DatabaseService,
    @Inject(BalanceService) private readonly balanceService: BalanceService,
    @Inject(IdempotencyService)
    private readonly idempotencyService: IdempotencyService,
  ) {}

  async listSaleReturns(
    tenantId: string,
    auth: AuthContext,
    filters: ListReturnsFilters = {},
  ): Promise<SaleReturnResponse[]> {
    const showCost = canViewCost(auth);
    return this.databaseService.withTenant(tenantId, async (tx) => {
      const conditions = [eq(saleReturns.tenantId, tenantId)];
      if (!filters.includeCancelled) {
        conditions.push(isNull(saleReturns.cancelledAt));
      }
      if (filters.partyId) {
        conditions.push(eq(saleReturns.customerId, filters.partyId));
      }
      if (filters.fromDate) {
        if (!isValidDateInput(filters.fromDate)) {
          throw new BadRequestException('تاريخ البداية غير صالح');
        }
        conditions.push(gte(saleReturns.date, filters.fromDate));
      }
      if (filters.toDate) {
        if (!isValidDateInput(filters.toDate)) {
          throw new BadRequestException('تاريخ النهاية غير صالح');
        }
        conditions.push(lte(saleReturns.date, filters.toDate));
      }

      const rows = await tx
        .select()
        .from(saleReturns)
        .where(and(...conditions))
        .orderBy(desc(saleReturns.date), desc(saleReturns.createdAt))
        .limit(200);

      if (rows.length === 0) return [];

      const returnIds = rows.map((r) => r.id);
      const saleIds = Array.from(
        new Set(rows.map((r) => r.saleId).filter((id): id is string => Boolean(id))),
      );

      const itemRows = await tx
        .select()
        .from(saleReturnItems)
        .where(
          and(
            eq(saleReturnItems.tenantId, tenantId),
            inArray(saleReturnItems.saleReturnId, returnIds),
          ),
        );
      const saleRows =
        saleIds.length > 0
          ? await tx
              .select({ id: sales.id, invoiceNo: sales.invoiceNo })
              .from(sales)
              .where(and(eq(sales.tenantId, tenantId), inArray(sales.id, saleIds)))
          : [];

      const itemsByReturn = new Map<string, SaleReturnItemRow[]>();
      for (const item of itemRows) {
        const list = itemsByReturn.get(item.saleReturnId) ?? [];
        list.push(item);
        itemsByReturn.set(item.saleReturnId, list);
      }

      const invoiceNoById = new Map<string, string>();
      for (const s of saleRows) {
        invoiceNoById.set(s.id, s.invoiceNo);
      }

      return rows.map((row) =>
        formatSaleReturn(
          row,
          row.saleId ? (invoiceNoById.get(row.saleId) ?? null) : null,
          itemsByReturn.get(row.id) ?? [],
          showCost,
        ),
      );
    });
  }

  async createSaleReturn(
    tenantId: string,
    rawInput: unknown,
    auth: AuthContext,
    idempotencyKey?: string,
  ): Promise<SaleReturnResponse> {
    const parsed = createSaleReturnSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات مرتجع البيع غير صالحة',
        errors: parsed.error.flatten(),
      });
    }

    const input: CreateSaleReturnInput = parsed.data;
    const showCost = canViewCost(auth);

    return this.databaseService.withTenant(tenantId, async (tx) =>
      this.idempotencyService.execute(
        tx,
        {
          tenantId,
          idempotencyKey,
          method: 'POST',
          path: '/returns/sales',
          payload: input,
          statusCode: 201,
        },
        async () => {
          let saleId: string | null = null;
          let saleInvoiceNo: string | null = null;
          let customerId: string | null = null;
          let customerNameSnapshot = '';
          let itemsSubtotal = 0;
          let discountShare = 0;
          let netSubtotal = 0;
          let taxShare = 0;
          let totalRefund = 0;
          let creditApplied = 0;
          let cashRefund = 0;

          const preparedItems: Array<{
            saleItemId: string | null;
            productId: string;
            productNameSnapshot: string;
            unitType: UnitType;
            unitLabelSnapshot: string;
            unitFactor: number;
            qty: number;
            baseQty: number;
            unitPrice: number;
            lineTotal: number;
            unitCostSnapshot: number;
          }> = [];

          if (input.mode === 'invoice') {
            const [saleMeta] = await tx
              .select({ id: sales.id, customerId: sales.customerId })
              .from(sales)
              .where(
                and(eq(sales.tenantId, tenantId), eq(sales.id, input.saleId)),
              )
              .limit(1);

            if (!saleMeta) {
              throw new NotFoundException('فاتورة البيع غير موجودة');
            }

            // Canonical lock order: safes -> customer -> sale
            await this.balanceService.lockSafes(tx, tenantId);
            if (saleMeta.customerId) {
              await this.balanceService.lockCustomer(
                tx,
                tenantId,
                saleMeta.customerId,
              );
            }
            await this.balanceService.lockSale(tx, tenantId, input.saleId);

            const settings = await this.balanceService.getTenantSettingsOrThrow(
              tx,
              tenantId,
            );
            this.balanceService.assertDateNotFuture(
              input.date,
              settings.timezone,
            );
            if (input.refundSafeType) {
              this.balanceService.assertSafeEnabled(
                input.refundSafeType,
                settings,
              );
            }

            const [sale] = await tx
              .select()
              .from(sales)
              .where(
                and(eq(sales.tenantId, tenantId), eq(sales.id, input.saleId)),
              )
              .limit(1);

            if (!sale) {
              throw new NotFoundException('فاتورة البيع غير موجودة');
            }
            if (sale.cancelledAt !== null) {
              throw new BadRequestException(
                'لا يمكن عمل مرتجع على فاتورة ملغاة',
              );
            }

            saleId = sale.id;
            saleInvoiceNo = sale.invoiceNo;
            customerId = sale.customerId ?? null;
            customerNameSnapshot = sale.customerNameSnapshot;

            const seenSaleItems = new Set<string>();
            for (const reqItem of input.items) {
              if (seenSaleItems.has(reqItem.saleItemId)) {
                throw new BadRequestException(
                  'لا يمكن تكرار نفس بند الفاتورة في طلب المرتجع الواحد',
                );
              }
              seenSaleItems.add(reqItem.saleItemId);
            }

            const sItems = await tx
              .select()
              .from(saleItems)
              .where(
                and(
                  eq(saleItems.tenantId, tenantId),
                  eq(saleItems.saleId, sale.id),
                ),
              );
            const prevReturns = await tx
              .select()
              .from(saleReturns)
              .where(
                and(
                  eq(saleReturns.tenantId, tenantId),
                  eq(saleReturns.saleId, sale.id),
                  isNull(saleReturns.cancelledAt),
                ),
              );

            const saleItemMap = new Map<string, SaleItemRow>();
            for (const si of sItems) {
              saleItemMap.set(si.id, si);
            }

            const prevReturnIds = prevReturns.map((r) => r.id);
            const prevReturnItems =
              prevReturnIds.length > 0
                ? await tx
                    .select()
                    .from(saleReturnItems)
                    .where(
                      and(
                        eq(saleReturnItems.tenantId, tenantId),
                        inArray(saleReturnItems.saleReturnId, prevReturnIds),
                      ),
                    )
                : [];

            const alreadyReturnedQtyMap = new Map<string, number>();
            for (const pri of prevReturnItems) {
              if (pri.saleItemId) {
                alreadyReturnedQtyMap.set(
                  pri.saleItemId,
                  (alreadyReturnedQtyMap.get(pri.saleItemId) ?? 0) + pri.qty,
                );
              }
            }

            const requestedQtyMap = new Map<string, number>();
            for (const reqItem of input.items) {
              const si = saleItemMap.get(reqItem.saleItemId);
              if (!si) {
                throw new BadRequestException(
                  'أحد البنود المحددة غير تابع لهذه الفاتورة',
                );
              }
              const alreadyReturned = alreadyReturnedQtyMap.get(si.id) ?? 0;
              const remainingReturnable = si.qty - alreadyReturned;
              if (reqItem.qty > remainingReturnable) {
                throw new BadRequestException(
                  `الكمية المرتجعة للصنف "${si.productNameSnapshot}" تتجاوز المتاح للإرجاع (${remainingReturnable})`,
                );
              }

              const unitPrice = parsePgBigInt(si.unitPrice);
              const lineTotal = reqItem.qty * unitPrice;
              const baseQty = reqItem.qty * si.unitFactor;
              if (
                !Number.isSafeInteger(baseQty) ||
                !Number.isSafeInteger(lineTotal)
              ) {
                throw new BadRequestException('قيمة البند تتجاوز الحد الآمن');
              }
              itemsSubtotal += lineTotal;
              if (!Number.isSafeInteger(itemsSubtotal)) {
                throw new BadRequestException('إجمالي المرتجع يتجاوز الحد الآمن');
              }
              requestedQtyMap.set(si.id, reqItem.qty);

              preparedItems.push({
                saleItemId: si.id,
                productId: si.productId,
                productNameSnapshot: si.productNameSnapshot,
                unitType: si.unitType as UnitType,
                unitLabelSnapshot: si.unitLabelSnapshot,
                unitFactor: si.unitFactor,
                qty: reqItem.qty,
                baseQty,
                unitPrice,
                lineTotal,
                unitCostSnapshot: parsePgBigInt(si.unitCostSnapshot),
              });
            }

            if (itemsSubtotal <= 0) {
              throw new BadRequestException(
                'يجب أن تكون قيمة المرتجع أكبر من صفر',
              );
            }

            const prevItemsSubtotal = prevReturns.reduce(
              (acc, r) => acc + parsePgBigInt(r.itemsSubtotal),
              0,
            );
            const prevDiscountShare = prevReturns.reduce(
              (acc, r) => acc + parsePgBigInt(r.discountShare),
              0,
            );
            const prevNetSubtotal = prevReturns.reduce(
              (acc, r) => acc + parsePgBigInt(r.netSubtotal),
              0,
            );
            const prevTaxShare = prevReturns.reduce(
              (acc, r) => acc + parsePgBigInt(r.taxShare),
              0,
            );
            const prevTotalRefund = prevReturns.reduce(
              (acc, r) => acc + parsePgBigInt(r.totalRefund),
              0,
            );
            const prevCreditApplied = prevReturns.reduce(
              (acc, r) => acc + parsePgBigInt(r.creditApplied),
              0,
            );

            const isReturningAllRemaining = sItems.every(
              (si) =>
                (alreadyReturnedQtyMap.get(si.id) ?? 0) +
                  (requestedQtyMap.get(si.id) ?? 0) ===
                si.qty,
            );

            const saleDiscount = parsePgBigInt(sale.discountAmount);
            const saleSubtotal = parsePgBigInt(sale.subtotal);
            const saleTax = parsePgBigInt(sale.taxAmount);
            const saleTotal = parsePgBigInt(sale.total);

            if (isReturningAllRemaining) {
              discountShare = Math.min(
                itemsSubtotal,
                Math.max(0, saleDiscount - prevDiscountShare),
              );
              netSubtotal = itemsSubtotal - discountShare;
              taxShare = Math.max(0, saleTax - prevTaxShare);
            } else {
              const cumDiscount = computeProportionalShare(
                prevItemsSubtotal + itemsSubtotal,
                saleSubtotal,
                saleDiscount,
              );
              discountShare = Math.min(
                itemsSubtotal,
                Math.max(0, cumDiscount - prevDiscountShare),
              );
              netSubtotal = itemsSubtotal - discountShare;
              const cumTax = computeTaxAmount(
                prevNetSubtotal + netSubtotal,
                sale.taxRateBps,
              );
              taxShare = Math.min(
                Math.max(0, saleTax - prevTaxShare),
                Math.max(0, cumTax - prevTaxShare),
              );
            }

            totalRefund = netSubtotal + taxShare;
            if (totalRefund <= 0) {
              throw new BadRequestException(
                'صافي قيمة المرتجع يجب أن يكون أكبر من صفر',
              );
            }
            if (prevTotalRefund + totalRefund > saleTotal) {
              throw new BadRequestException(
                'إجمالي المرتجعات التراكمية يتجاوز إجمالي الفاتورة الأصلية',
              );
            }

            if (customerId) {
              const currentCustomerBalance =
                await this.balanceService.computeCustomerBalance(
                  tx,
                  tenantId,
                  customerId,
                );
              const invoiceRemainingOutstanding = Math.max(
                0,
                parsePgBigInt(sale.remainingAmount) - prevCreditApplied,
              );
              const effectiveOutstanding = Math.min(
                Math.max(0, currentCustomerBalance),
                invoiceRemainingOutstanding,
              );
              creditApplied = Math.min(totalRefund, effectiveOutstanding);
              cashRefund = totalRefund - creditApplied;
            } else {
              creditApplied = 0;
              cashRefund = totalRefund;
            }
          } else {
            // mode === 'account'
            customerId = input.customerId;
            await this.balanceService.lockSafes(tx, tenantId);
            await this.balanceService.lockCustomer(tx, tenantId, customerId);

            const settings = await this.balanceService.getTenantSettingsOrThrow(
              tx,
              tenantId,
            );
            this.balanceService.assertDateNotFuture(
              input.date,
              settings.timezone,
            );
            if (input.refundSafeType) {
              this.balanceService.assertSafeEnabled(
                input.refundSafeType,
                settings,
              );
            }

            const [customer] = await tx
              .select()
              .from(customers)
              .where(
                and(
                  eq(customers.tenantId, tenantId),
                  eq(customers.id, customerId),
                ),
              )
              .limit(1);

            if (!customer || !customer.isActive) {
              throw new BadRequestException('العميل غير موجود أو معطّل');
            }
            customerNameSnapshot = customer.name;

            const uniqueProductIds = Array.from(
              new Set(input.items.map((item) => item.productId)),
            );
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
            for (const p of productRows) {
              productMap.set(p.id, p);
            }

            for (const reqItem of input.items) {
              const product = productMap.get(reqItem.productId);
              if (!product || !product.isActive) {
                throw new BadRequestException(
                  'أحد الأصناف المختارة غير موجود أو معطّل',
                );
              }
              let unitFactor = 1;
              let unitLabelSnapshot = product.minorUnitLabel;
              if (reqItem.unitType === 'major') {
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

              const baseQty = reqItem.qty * unitFactor;
              const lineTotal = reqItem.qty * reqItem.unitPrice;
              if (
                !Number.isSafeInteger(baseQty) ||
                !Number.isSafeInteger(lineTotal)
              ) {
                throw new BadRequestException('قيمة البند تتجاوز الحد الآمن');
              }
              itemsSubtotal += lineTotal;
              if (!Number.isSafeInteger(itemsSubtotal)) {
                throw new BadRequestException('إجمالي المرتجع يتجاوز الحد الآمن');
              }

              preparedItems.push({
                saleItemId: null,
                productId: product.id,
                productNameSnapshot: product.name,
                unitType: reqItem.unitType,
                unitLabelSnapshot,
                unitFactor,
                qty: reqItem.qty,
                baseQty,
                unitPrice: reqItem.unitPrice,
                lineTotal,
                unitCostSnapshot: parsePgBigInt(product.unitCost),
              });
            }

            if (itemsSubtotal <= 0) {
              throw new BadRequestException(
                'يجب أن تكون قيمة المرتجع أكبر من صفر',
              );
            }

            discountShare = 0;
            netSubtotal = itemsSubtotal;
            taxShare = 0;
            totalRefund = itemsSubtotal;

            const currentCustomerBalance =
              await this.balanceService.computeCustomerBalance(
                tx,
                tenantId,
                customerId,
              );
            creditApplied = Math.min(
              totalRefund,
              Math.max(0, currentCustomerBalance),
            );
            cashRefund = totalRefund - creditApplied;
          }

          let refundSafeType: SafeType | null = input.refundSafeType ?? null;
          if (cashRefund > 0) {
            if (!refundSafeType) {
              throw new BadRequestException(
                'يجب اختيار الخزنة لرد المبلغ النقدي للعميل',
              );
            }
            const safeBalances = await this.balanceService.computeSafeBalances(
              tx,
              tenantId,
            );
            if (safeBalances[refundSafeType] < cashRefund) {
              throw new BadRequestException(
                `رصيد ${safeLabelAr(refundSafeType)} غير كافٍ لرد المبلغ النقدي`,
              );
            }
          } else {
            refundSafeType = null;
          }

          // Restore stock per distinct product (sorted)
          const restoreByProduct = new Map<string, number>();
          for (const item of preparedItems) {
            restoreByProduct.set(
              item.productId,
              (restoreByProduct.get(item.productId) ?? 0) + item.baseQty,
            );
          }
          for (const productId of Array.from(restoreByProduct.keys()).sort()) {
            const qtyToAdd = restoreByProduct.get(productId) ?? 0;
            await tx
              .update(products)
              .set({
                stockQty: sql`${products.stockQty} + ${qtyToAdd}`,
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
              nextSaleReturnSerial: sql`${tenantSettings.nextSaleReturnSerial} + 1`,
              updatedAt: new Date(),
            })
            .where(eq(tenantSettings.tenantId, tenantId))
            .returning({ nextSerial: tenantSettings.nextSaleReturnSerial });
          const returnNo = `SRT-${String((serialRow?.nextSerial ?? 2) - 1).padStart(6, '0')}`;

          const [insertedReturn] = await tx
            .insert(saleReturns)
            .values({
              tenantId,
              returnNo,
              mode: input.mode,
              saleId,
              customerId,
              customerNameSnapshot,
              date: input.date,
              itemsSubtotal,
              discountShare,
              netSubtotal,
              taxShare,
              totalRefund,
              creditApplied,
              cashRefund,
              refundSafeType,
              notes: input.notes,
              createdByUserId: auth.userId,
            })
            .returning();

          const insertedItems = await tx
            .insert(saleReturnItems)
            .values(
              preparedItems.map((item) => ({
                tenantId,
                saleReturnId: insertedReturn.id,
                ...item,
              })),
            )
            .returning();

          return formatSaleReturn(
            insertedReturn,
            saleInvoiceNo,
            insertedItems,
            showCost,
          );
        },
      ),
    );
  }

  async cancelSaleReturn(
    tenantId: string,
    returnId: string,
    rawInput: unknown,
    auth: AuthContext,
  ): Promise<SaleReturnResponse> {
    const parsed = cancelRecordSchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات إلغاء المرتجع غير صالحة',
        errors: parsed.error.flatten(),
      });
    }
    const input: CancelRecordInput = parsed.data;
    const showCost = canViewCost(auth);

    return this.databaseService.withTenant(tenantId, async (tx) => {
      const [meta] = await tx
        .select({
          id: saleReturns.id,
          customerId: saleReturns.customerId,
          saleId: saleReturns.saleId,
        })
        .from(saleReturns)
        .where(
          and(eq(saleReturns.tenantId, tenantId), eq(saleReturns.id, returnId)),
        )
        .limit(1);

      if (!meta) {
        throw new NotFoundException('مرتجع البيع غير موجود');
      }

      // Canonical lock order: safes -> customer -> sale
      await this.balanceService.lockSafes(tx, tenantId);
      if (meta.customerId) {
        await this.balanceService.lockCustomer(tx, tenantId, meta.customerId);
      }
      if (meta.saleId) {
        await this.balanceService.lockSale(tx, tenantId, meta.saleId);
      }

      const [existing] = await tx
        .select()
        .from(saleReturns)
        .where(
          and(eq(saleReturns.tenantId, tenantId), eq(saleReturns.id, returnId)),
        )
        .limit(1);

      if (!existing) {
        throw new NotFoundException('مرتجع البيع غير موجود');
      }
      if (existing.cancelledAt !== null) {
        throw new BadRequestException('تم إلغاء هذا المرتجع مسبقاً');
      }

      if (
        parsePgBigInt(existing.cashRefund) > 0 &&
        existing.refundSafeType === 'card'
      ) {
        const settings = await this.balanceService.getTenantSettingsOrThrow(
          tx,
          tenantId,
        );
        this.balanceService.assertSafeEnabled('card', settings);
      }

      const items = await tx
        .select()
        .from(saleReturnItems)
        .where(
          and(
            eq(saleReturnItems.tenantId, tenantId),
            eq(saleReturnItems.saleReturnId, returnId),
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
            `لا يمكن إلغاء مرتجع البيع لأن المخزون الحالي للصنف "${name}" غير كافٍ`,
          );
        }
      }

      const [updatedReturn] = await tx
        .update(saleReturns)
        .set({
          cancelledAt: new Date(),
          cancelledByUserId: auth.userId,
          cancelReason: input.reason || null,
        })
        .where(
          and(eq(saleReturns.tenantId, tenantId), eq(saleReturns.id, returnId)),
        )
        .returning();

      let saleInvoiceNo: string | null = null;
      if (updatedReturn.saleId) {
        const [saleRow] = await tx
          .select({ invoiceNo: sales.invoiceNo })
          .from(sales)
          .where(
            and(
              eq(sales.tenantId, tenantId),
              eq(sales.id, updatedReturn.saleId),
            ),
          )
          .limit(1);
        saleInvoiceNo = saleRow?.invoiceNo ?? null;
      }

      return formatSaleReturn(updatedReturn, saleInvoiceNo, items, showCost);
    });
  }

  async listPurchaseReturns(
    tenantId: string,
    filters: ListReturnsFilters = {},
  ): Promise<PurchaseReturnResponse[]> {
    return this.databaseService.withTenant(tenantId, async (tx) => {
      const conditions = [eq(purchaseReturns.tenantId, tenantId)];
      if (!filters.includeCancelled) {
        conditions.push(isNull(purchaseReturns.cancelledAt));
      }
      if (filters.partyId) {
        conditions.push(eq(purchaseReturns.supplierId, filters.partyId));
      }
      if (filters.fromDate) {
        if (!isValidDateInput(filters.fromDate)) {
          throw new BadRequestException('تاريخ البداية غير صالح');
        }
        conditions.push(gte(purchaseReturns.date, filters.fromDate));
      }
      if (filters.toDate) {
        if (!isValidDateInput(filters.toDate)) {
          throw new BadRequestException('تاريخ النهاية غير صالح');
        }
        conditions.push(lte(purchaseReturns.date, filters.toDate));
      }

      const rows = await tx
        .select()
        .from(purchaseReturns)
        .where(and(...conditions))
        .orderBy(desc(purchaseReturns.date), desc(purchaseReturns.createdAt))
        .limit(200);

      if (rows.length === 0) return [];

      const returnIds = rows.map((r) => r.id);
      const purchaseIds = Array.from(
        new Set(
          rows.map((r) => r.purchaseId).filter((id): id is string => Boolean(id)),
        ),
      );

      const itemRows = await tx
        .select()
        .from(purchaseReturnItems)
        .where(
          and(
            eq(purchaseReturnItems.tenantId, tenantId),
            inArray(purchaseReturnItems.purchaseReturnId, returnIds),
          ),
        );
      const purchaseRows =
        purchaseIds.length > 0
          ? await tx
              .select({ id: purchases.id, purchaseNo: purchases.purchaseNo })
              .from(purchases)
              .where(
                and(
                  eq(purchases.tenantId, tenantId),
                  inArray(purchases.id, purchaseIds),
                ),
              )
          : [];

      const itemsByReturn = new Map<string, PurchaseReturnItemRow[]>();
      for (const item of itemRows) {
        const list = itemsByReturn.get(item.purchaseReturnId) ?? [];
        list.push(item);
        itemsByReturn.set(item.purchaseReturnId, list);
      }

      const purchaseNoById = new Map<string, string>();
      for (const p of purchaseRows) {
        purchaseNoById.set(p.id, p.purchaseNo);
      }

      return rows.map((row) =>
        formatPurchaseReturn(
          row,
          row.purchaseId ? (purchaseNoById.get(row.purchaseId) ?? null) : null,
          itemsByReturn.get(row.id) ?? [],
        ),
      );
    });
  }

  async createPurchaseReturn(
    tenantId: string,
    rawInput: unknown,
    auth: AuthContext,
    idempotencyKey?: string,
  ): Promise<PurchaseReturnResponse> {
    const parsed = createPurchaseReturnSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات مرتجع التوريد غير صالحة',
        errors: parsed.error.flatten(),
      });
    }

    const input: CreatePurchaseReturnInput = parsed.data;

    return this.databaseService.withTenant(tenantId, async (tx) =>
      this.idempotencyService.execute(
        tx,
        {
          tenantId,
          idempotencyKey,
          method: 'POST',
          path: '/returns/purchases',
          payload: input,
          statusCode: 201,
        },
        async () => {
          let purchaseId: string | null = null;
          let purchaseNo: string | null = null;
          let supplierId: string;
          let supplierNameSnapshot = '';
          let itemsSubtotal = 0;
          let discountShare = 0;
          let totalRefund = 0;
          let creditApplied = 0;
          let cashRefund = 0;

          const preparedItems: Array<{
            purchaseItemId: string | null;
            productId: string;
            productNameSnapshot: string;
            unitType: UnitType;
            unitLabelSnapshot: string;
            unitFactor: number;
            qty: number;
            baseQty: number;
            unitCost: number;
            lineTotal: number;
          }> = [];

          if (input.mode === 'invoice') {
            const [purMeta] = await tx
              .select({ id: purchases.id, supplierId: purchases.supplierId })
              .from(purchases)
              .where(
                and(
                  eq(purchases.tenantId, tenantId),
                  eq(purchases.id, input.purchaseId),
                ),
              )
              .limit(1);

            if (!purMeta) {
              throw new NotFoundException('فاتورة المشتريات غير موجودة');
            }

            // Canonical lock order: safes -> supplier -> purchase
            await this.balanceService.lockSafes(tx, tenantId);
            await this.balanceService.lockSupplier(
              tx,
              tenantId,
              purMeta.supplierId,
            );
            await this.balanceService.lockPurchase(
              tx,
              tenantId,
              input.purchaseId,
            );

            const settings = await this.balanceService.getTenantSettingsOrThrow(
              tx,
              tenantId,
            );
            this.balanceService.assertDateNotFuture(
              input.date,
              settings.timezone,
            );
            if (input.refundSafeType) {
              this.balanceService.assertSafeEnabled(
                input.refundSafeType,
                settings,
              );
            }

            const [purchase] = await tx
              .select()
              .from(purchases)
              .where(
                and(
                  eq(purchases.tenantId, tenantId),
                  eq(purchases.id, input.purchaseId),
                ),
              )
              .limit(1);

            if (!purchase) {
              throw new NotFoundException('فاتورة المشتريات غير موجودة');
            }
            if (purchase.cancelledAt !== null) {
              throw new BadRequestException(
                'لا يمكن عمل مرتجع توريد على فاتورة ملغاة',
              );
            }

            purchaseId = purchase.id;
            purchaseNo = purchase.purchaseNo;
            supplierId = purchase.supplierId;
            supplierNameSnapshot = purchase.supplierNameSnapshot;

            const seenPurchaseItems = new Set<string>();
            for (const reqItem of input.items) {
              if (seenPurchaseItems.has(reqItem.purchaseItemId)) {
                throw new BadRequestException(
                  'لا يمكن تكرار نفس بند الفاتورة في طلب المرتجع الواحد',
                );
              }
              seenPurchaseItems.add(reqItem.purchaseItemId);
            }

            const pItems = await tx
              .select()
              .from(purchaseItems)
              .where(
                and(
                  eq(purchaseItems.tenantId, tenantId),
                  eq(purchaseItems.purchaseId, purchase.id),
                ),
              );
            const prevReturns = await tx
              .select()
              .from(purchaseReturns)
              .where(
                and(
                  eq(purchaseReturns.tenantId, tenantId),
                  eq(purchaseReturns.purchaseId, purchase.id),
                  isNull(purchaseReturns.cancelledAt),
                ),
              );

            const purchaseItemMap = new Map<string, PurchaseItemRow>();
            for (const pi of pItems) {
              purchaseItemMap.set(pi.id, pi);
            }

            const prevReturnIds = prevReturns.map((r) => r.id);
            const prevReturnItems =
              prevReturnIds.length > 0
                ? await tx
                    .select()
                    .from(purchaseReturnItems)
                    .where(
                      and(
                        eq(purchaseReturnItems.tenantId, tenantId),
                        inArray(
                          purchaseReturnItems.purchaseReturnId,
                          prevReturnIds,
                        ),
                      ),
                    )
                : [];

            const alreadyReturnedQtyMap = new Map<string, number>();
            for (const pri of prevReturnItems) {
              if (pri.purchaseItemId) {
                alreadyReturnedQtyMap.set(
                  pri.purchaseItemId,
                  (alreadyReturnedQtyMap.get(pri.purchaseItemId) ?? 0) + pri.qty,
                );
              }
            }

            const requestedQtyMap = new Map<string, number>();
            for (const reqItem of input.items) {
              const pi = purchaseItemMap.get(reqItem.purchaseItemId);
              if (!pi) {
                throw new BadRequestException(
                  'أحد البنود المحددة غير تابع لهذه الفاتورة',
                );
              }
              const alreadyReturned = alreadyReturnedQtyMap.get(pi.id) ?? 0;
              const remainingReturnable = pi.qty - alreadyReturned;
              if (reqItem.qty > remainingReturnable) {
                throw new BadRequestException(
                  `الكمية المرتجعة للصنف "${pi.productNameSnapshot}" تتجاوز المتاح للإرجاع (${remainingReturnable})`,
                );
              }

              const unitCost = parsePgBigInt(pi.unitCost);
              const lineTotal = reqItem.qty * unitCost;
              const baseQty = reqItem.qty * pi.unitFactor;
              if (
                !Number.isSafeInteger(baseQty) ||
                !Number.isSafeInteger(lineTotal)
              ) {
                throw new BadRequestException('قيمة البند تتجاوز الحد الآمن');
              }
              itemsSubtotal += lineTotal;
              if (!Number.isSafeInteger(itemsSubtotal)) {
                throw new BadRequestException(
                  'إجمالي مرتجع التوريد يتجاوز الحد الآمن',
                );
              }
              requestedQtyMap.set(pi.id, reqItem.qty);

              preparedItems.push({
                purchaseItemId: pi.id,
                productId: pi.productId,
                productNameSnapshot: pi.productNameSnapshot,
                unitType: pi.unitType as UnitType,
                unitLabelSnapshot: pi.unitLabelSnapshot,
                unitFactor: pi.unitFactor,
                qty: reqItem.qty,
                baseQty,
                unitCost,
                lineTotal,
              });
            }

            if (itemsSubtotal <= 0) {
              throw new BadRequestException(
                'يجب أن تكون قيمة مرتجع التوريد أكبر من صفر',
              );
            }

            const prevItemsSubtotal = prevReturns.reduce(
              (acc, r) => acc + parsePgBigInt(r.itemsSubtotal),
              0,
            );
            const prevDiscountShare = prevReturns.reduce(
              (acc, r) => acc + parsePgBigInt(r.discountShare),
              0,
            );
            const prevTotalRefund = prevReturns.reduce(
              (acc, r) => acc + parsePgBigInt(r.totalRefund),
              0,
            );
            const prevCreditApplied = prevReturns.reduce(
              (acc, r) => acc + parsePgBigInt(r.creditApplied),
              0,
            );

            const isReturningAllRemaining = pItems.every(
              (pi) =>
                (alreadyReturnedQtyMap.get(pi.id) ?? 0) +
                  (requestedQtyMap.get(pi.id) ?? 0) ===
                pi.qty,
            );

            const purchaseDiscount = parsePgBigInt(purchase.discountAmount);
            const purchaseSubtotal = parsePgBigInt(purchase.subtotal);
            const purchaseTotal = parsePgBigInt(purchase.total);

            if (isReturningAllRemaining) {
              discountShare = Math.min(
                itemsSubtotal,
                Math.max(0, purchaseDiscount - prevDiscountShare),
              );
            } else {
              const cumDiscount = computeProportionalShare(
                prevItemsSubtotal + itemsSubtotal,
                purchaseSubtotal,
                purchaseDiscount,
              );
              discountShare = Math.min(
                itemsSubtotal,
                Math.max(0, cumDiscount - prevDiscountShare),
              );
            }

            totalRefund = itemsSubtotal - discountShare;
            if (totalRefund <= 0) {
              throw new BadRequestException(
                'صافي قيمة مرتجع التوريد يجب أن يكون أكبر من صفر',
              );
            }
            if (prevTotalRefund + totalRefund > purchaseTotal) {
              throw new BadRequestException(
                'إجمالي مرتجعات التوريد التراكمية يتجاوز إجمالي الفاتورة الأصلية',
              );
            }

            const currentSupplierBalance =
              await this.balanceService.computeSupplierBalance(
                tx,
                tenantId,
                supplierId,
              );
            const invoiceRemainingOutstanding = Math.max(
              0,
              parsePgBigInt(purchase.remainingAmount) - prevCreditApplied,
            );
            const effectiveOutstanding = Math.min(
              Math.max(0, currentSupplierBalance),
              invoiceRemainingOutstanding,
            );
            creditApplied = Math.min(totalRefund, effectiveOutstanding);
            cashRefund = totalRefund - creditApplied;
          } else {
            // mode === 'account'
            supplierId = input.supplierId;
            await this.balanceService.lockSafes(tx, tenantId);
            await this.balanceService.lockSupplier(tx, tenantId, supplierId);

            const settings = await this.balanceService.getTenantSettingsOrThrow(
              tx,
              tenantId,
            );
            this.balanceService.assertDateNotFuture(
              input.date,
              settings.timezone,
            );
            if (input.refundSafeType) {
              this.balanceService.assertSafeEnabled(
                input.refundSafeType,
                settings,
              );
            }

            const [supplier] = await tx
              .select()
              .from(suppliers)
              .where(
                and(
                  eq(suppliers.tenantId, tenantId),
                  eq(suppliers.id, supplierId),
                ),
              )
              .limit(1);

            if (!supplier || !supplier.isActive) {
              throw new BadRequestException('المورد غير موجود أو معطّل');
            }
            supplierNameSnapshot = supplier.name;

            const uniqueProductIds = Array.from(
              new Set(input.items.map((item) => item.productId)),
            );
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
            for (const p of productRows) {
              productMap.set(p.id, p);
            }

            for (const reqItem of input.items) {
              const product = productMap.get(reqItem.productId);
              if (!product || !product.isActive) {
                throw new BadRequestException(
                  'أحد الأصناف المختارة غير موجود أو معطّل',
                );
              }
              let unitFactor = 1;
              let unitLabelSnapshot = product.minorUnitLabel;
              if (reqItem.unitType === 'major') {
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

              const baseQty = reqItem.qty * unitFactor;
              const lineTotal = reqItem.qty * reqItem.unitCost;
              if (
                !Number.isSafeInteger(baseQty) ||
                !Number.isSafeInteger(lineTotal)
              ) {
                throw new BadRequestException('قيمة البند تتجاوز الحد الآمن');
              }
              itemsSubtotal += lineTotal;
              if (!Number.isSafeInteger(itemsSubtotal)) {
                throw new BadRequestException(
                  'إجمالي مرتجع التوريد يتجاوز الحد الآمن',
                );
              }

              preparedItems.push({
                purchaseItemId: null,
                productId: product.id,
                productNameSnapshot: product.name,
                unitType: reqItem.unitType,
                unitLabelSnapshot,
                unitFactor,
                qty: reqItem.qty,
                baseQty,
                unitCost: reqItem.unitCost,
                lineTotal,
              });
            }

            if (itemsSubtotal <= 0) {
              throw new BadRequestException(
                'يجب أن تكون قيمة مرتجع التوريد أكبر من صفر',
              );
            }

            discountShare = 0;
            totalRefund = itemsSubtotal;

            const currentSupplierBalance =
              await this.balanceService.computeSupplierBalance(
                tx,
                tenantId,
                supplierId,
              );
            creditApplied = Math.min(
              totalRefund,
              Math.max(0, currentSupplierBalance),
            );
            cashRefund = totalRefund - creditApplied;
          }

          let refundSafeType: SafeType | null = input.refundSafeType ?? null;
          if (cashRefund > 0) {
            if (!refundSafeType) {
              throw new BadRequestException(
                'يجب اختيار الخزنة لاستلام الاسترداد النقدي من المورد',
              );
            }
          } else {
            refundSafeType = null;
          }

          // Atomic conditional stock decrements (sorted by productId)
          const deductByProduct = new Map<string, number>();
          const nameByProduct = new Map<string, string>();
          for (const item of preparedItems) {
            deductByProduct.set(
              item.productId,
              (deductByProduct.get(item.productId) ?? 0) + item.baseQty,
            );
            nameByProduct.set(item.productId, item.productNameSnapshot);
          }

          for (const productId of Array.from(deductByProduct.keys()).sort()) {
            const qtyNeeded = deductByProduct.get(productId) ?? 0;
            const updated = await tx
              .update(products)
              .set({
                stockQty: sql`${products.stockQty} - ${qtyNeeded}`,
                updatedAt: new Date(),
              })
              .where(
                and(
                  eq(products.tenantId, tenantId),
                  eq(products.id, productId),
                  gte(products.stockQty, qtyNeeded),
                ),
              )
              .returning({ id: products.id });

            if (updated.length === 0) {
              const name = nameByProduct.get(productId) ?? '';
              throw new BadRequestException(
                `المخزون غير كافٍ لإرجاع الصنف: ${name}`,
              );
            }
          }

          // Atomic serial allocation
          const [serialRow] = await tx
            .update(tenantSettings)
            .set({
              nextPurchaseReturnSerial: sql`${tenantSettings.nextPurchaseReturnSerial} + 1`,
              updatedAt: new Date(),
            })
            .where(eq(tenantSettings.tenantId, tenantId))
            .returning({
              nextSerial: tenantSettings.nextPurchaseReturnSerial,
            });
          const returnNo = `PRT-${String((serialRow?.nextSerial ?? 2) - 1).padStart(6, '0')}`;

          const [insertedReturn] = await tx
            .insert(purchaseReturns)
            .values({
              tenantId,
              returnNo,
              mode: input.mode,
              purchaseId,
              supplierId,
              supplierNameSnapshot,
              date: input.date,
              itemsSubtotal,
              discountShare,
              totalRefund,
              creditApplied,
              cashRefund,
              refundSafeType,
              notes: input.notes,
              createdByUserId: auth.userId,
            })
            .returning();

          const insertedItems = await tx
            .insert(purchaseReturnItems)
            .values(
              preparedItems.map((item) => ({
                tenantId,
                purchaseReturnId: insertedReturn.id,
                ...item,
              })),
            )
            .returning();

          return formatPurchaseReturn(insertedReturn, purchaseNo, insertedItems);
        },
      ),
    );
  }

  async cancelPurchaseReturn(
    tenantId: string,
    returnId: string,
    rawInput: unknown,
    auth: AuthContext,
  ): Promise<PurchaseReturnResponse> {
    const parsed = cancelRecordSchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات إلغاء مرتجع التوريد غير صالحة',
        errors: parsed.error.flatten(),
      });
    }
    const input: CancelRecordInput = parsed.data;

    return this.databaseService.withTenant(tenantId, async (tx) => {
      const [meta] = await tx
        .select({
          id: purchaseReturns.id,
          supplierId: purchaseReturns.supplierId,
          purchaseId: purchaseReturns.purchaseId,
        })
        .from(purchaseReturns)
        .where(
          and(
            eq(purchaseReturns.tenantId, tenantId),
            eq(purchaseReturns.id, returnId),
          ),
        )
        .limit(1);

      if (!meta) {
        throw new NotFoundException('مرتجع التوريد غير موجود');
      }

      // Canonical lock order: safes -> supplier -> purchase
      await this.balanceService.lockSafes(tx, tenantId);
      await this.balanceService.lockSupplier(tx, tenantId, meta.supplierId);
      if (meta.purchaseId) {
        await this.balanceService.lockPurchase(tx, tenantId, meta.purchaseId);
      }

      const [existing] = await tx
        .select()
        .from(purchaseReturns)
        .where(
          and(
            eq(purchaseReturns.tenantId, tenantId),
            eq(purchaseReturns.id, returnId),
          ),
        )
        .limit(1);

      if (!existing) {
        throw new NotFoundException('مرتجع التوريد غير موجود');
      }
      if (existing.cancelledAt !== null) {
        throw new BadRequestException('تم إلغاء هذا المرتجع مسبقاً');
      }

      const cashRefund = parsePgBigInt(existing.cashRefund);
      if (cashRefund > 0 && existing.refundSafeType) {
        const safeBalances = await this.balanceService.computeSafeBalances(
          tx,
          tenantId,
        );
        const safe = existing.refundSafeType as SafeType;
        if (safeBalances[safe] < cashRefund) {
          throw new BadRequestException(
            `لا يمكن إلغاء مرتجع التوريد لأن رصيد ${safeLabelAr(safe)} الحالي غير كافٍ`,
          );
        }
      }

      const items = await tx
        .select()
        .from(purchaseReturnItems)
        .where(
          and(
            eq(purchaseReturnItems.tenantId, tenantId),
            eq(purchaseReturnItems.purchaseReturnId, returnId),
          ),
        );

      const restoreByProduct = new Map<string, number>();
      for (const item of items) {
        restoreByProduct.set(
          item.productId,
          (restoreByProduct.get(item.productId) ?? 0) + item.baseQty,
        );
      }

      for (const productId of Array.from(restoreByProduct.keys()).sort()) {
        const qtyToAdd = restoreByProduct.get(productId) ?? 0;
        await tx
          .update(products)
          .set({
            stockQty: sql`${products.stockQty} + ${qtyToAdd}`,
            updatedAt: new Date(),
          })
          .where(
            and(eq(products.tenantId, tenantId), eq(products.id, productId)),
          );
      }

      const [updatedReturn] = await tx
        .update(purchaseReturns)
        .set({
          cancelledAt: new Date(),
          cancelledByUserId: auth.userId,
          cancelReason: input.reason || null,
        })
        .where(
          and(
            eq(purchaseReturns.tenantId, tenantId),
            eq(purchaseReturns.id, returnId),
          ),
        )
        .returning();

      let purchaseNo: string | null = null;
      if (updatedReturn.purchaseId) {
        const [pRow] = await tx
          .select({ purchaseNo: purchases.purchaseNo })
          .from(purchases)
          .where(
            and(
              eq(purchases.tenantId, tenantId),
              eq(purchases.id, updatedReturn.purchaseId),
            ),
          )
          .limit(1);
        purchaseNo = pRow?.purchaseNo ?? null;
      }

      return formatPurchaseReturn(updatedReturn, purchaseNo, items);
    });
  }
}
