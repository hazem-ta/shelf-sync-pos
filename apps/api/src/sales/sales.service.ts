import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type CancelRecordInput,
  cancelRecordSchema,
  computeTaxAmount,
  type CreateSaleInput,
  createSaleSchema,
  type EmailDispatchResponse,
  isValidDateInput,
  type PaymentStatusFilter,
  type SaleDetailResponse,
  type SaleItemResponse,
  type SaleResponse,
  type SaleReturnResponse,
  sendInvoiceEmailSchema,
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
  customers,
  type ProductRow,
  products,
  type SaleItemRow,
  type SaleReturnItemRow,
  type SaleReturnRow,
  type SaleRow,
  saleItems,
  saleReturnItems,
  saleReturns,
  sales,
  tenantSettings,
} from '../database/schema';
import { BalanceService } from '../domain/balance.service';
import { IdempotencyService } from '../domain/idempotency.service';
import { NotificationsService } from '../notifications/notifications.service';

export interface ListSalesFilters {
  search?: string;
  customerId?: string;
  fromDate?: string;
  toDate?: string;
  paymentStatus?: PaymentStatusFilter;
  includeCancelled?: boolean;
}

function canViewCost(auth: AuthContext): boolean {
  return (
    auth.permissions.has('catalog:manage') ||
    auth.permissions.has('reports:profit')
  );
}

function formatSaleRow(row: SaleRow): SaleResponse {
  return {
    id: row.id,
    invoiceNo: row.invoiceNo,
    customerId: row.customerId ?? null,
    customerNameSnapshot: row.customerNameSnapshot,
    date: row.date,
    subtotal: parsePgBigInt(row.subtotal),
    discountAmount: parsePgBigInt(row.discountAmount),
    taxRateBps: row.taxRateBps,
    taxAmount: parsePgBigInt(row.taxAmount),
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

function formatSaleItemRow(
  row: SaleItemRow,
  returnedQty: number,
  showCost: boolean,
): SaleItemResponse {
  return {
    id: row.id,
    saleId: row.saleId,
    productId: row.productId,
    productNameSnapshot: row.productNameSnapshot,
    productCompanySnapshot: row.productCompanySnapshot,
    unitType: row.unitType as UnitType,
    unitLabelSnapshot: row.unitLabelSnapshot,
    unitFactor: row.unitFactor,
    qty: row.qty,
    baseQty: row.baseQty,
    unitPrice: parsePgBigInt(row.unitPrice),
    lineTotal: parsePgBigInt(row.lineTotal),
    unitCostSnapshot: showCost ? parsePgBigInt(row.unitCostSnapshot) : null,
    returnedQty,
    remainingReturnableQty: Math.max(0, row.qty - returnedQty),
  };
}

function formatSaleReturnHeader(
  row: SaleReturnRow,
  invoiceNo: string | null,
  items: SaleReturnItemRow[],
  showCost: boolean,
): SaleReturnResponse {
  return {
    id: row.id,
    returnNo: row.returnNo,
    mode: row.mode as 'invoice' | 'account',
    saleId: row.saleId ?? null,
    saleInvoiceNo: invoiceNo,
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

@Injectable()
export class SalesService {
  constructor(
    @Inject(DatabaseService) private readonly databaseService: DatabaseService,
    @Inject(BalanceService) private readonly balanceService: BalanceService,
    @Inject(IdempotencyService)
    private readonly idempotencyService: IdempotencyService,
    @Inject(NotificationsService)
    private readonly notificationsService: NotificationsService,
  ) {}

  async listSales(
    tenantId: string,
    _auth: AuthContext,
    filters: ListSalesFilters = {},
  ): Promise<SaleResponse[]> {
    return this.databaseService.withTenant(tenantId, async (tx) => {
      const conditions = [eq(sales.tenantId, tenantId)];

      if (!filters.includeCancelled) {
        conditions.push(isNull(sales.cancelledAt));
      }
      if (filters.customerId) {
        conditions.push(eq(sales.customerId, filters.customerId));
      }
      if (filters.fromDate) {
        if (!isValidDateInput(filters.fromDate)) {
          throw new BadRequestException('تاريخ البداية غير صالح');
        }
        conditions.push(gte(sales.date, filters.fromDate));
      }
      if (filters.toDate) {
        if (!isValidDateInput(filters.toDate)) {
          throw new BadRequestException('تاريخ النهاية غير صالح');
        }
        conditions.push(lte(sales.date, filters.toDate));
      }
      if (filters.paymentStatus === 'paid') {
        conditions.push(eq(sales.remainingAmount, 0));
      } else if (filters.paymentStatus === 'partial') {
        conditions.push(gt(sales.paidTotal, 0));
        conditions.push(gt(sales.remainingAmount, 0));
      } else if (filters.paymentStatus === 'credit') {
        conditions.push(eq(sales.paidTotal, 0));
        conditions.push(gt(sales.remainingAmount, 0));
      }

      const trimmedSearch = filters.search?.trim();
      if (trimmedSearch) {
        conditions.push(
          or(
            ilike(sales.invoiceNo, `%${trimmedSearch}%`),
            ilike(sales.customerNameSnapshot, `%${trimmedSearch}%`),
            ilike(sales.notes, `%${trimmedSearch}%`),
          )!,
        );
      }

      const rows = await tx
        .select()
        .from(sales)
        .where(and(...conditions))
        .orderBy(desc(sales.date), desc(sales.createdAt))
        .limit(200);

      return rows.map(formatSaleRow);
    });
  }

  async getSaleById(
    tenantId: string,
    auth: AuthContext,
    saleId: string,
  ): Promise<SaleDetailResponse> {
    return this.databaseService.withTenant(tenantId, async (tx) =>
      this.loadSaleDetail(tx, tenantId, saleId, canViewCost(auth)),
    );
  }

  async createSale(
    tenantId: string,
    rawInput: unknown,
    auth: AuthContext,
    idempotencyKey?: string,
  ): Promise<SaleDetailResponse> {
    const parsed = createSaleSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات فاتورة البيع غير صالحة',
        errors: parsed.error.flatten(),
      });
    }

    const input: CreateSaleInput = parsed.data;
    const showCost = canViewCost(auth);

    return this.databaseService.withTenant(tenantId, async (tx) =>
      this.idempotencyService.execute(
        tx,
        {
          tenantId,
          idempotencyKey,
          method: 'POST',
          path: '/sales',
          payload: input,
          statusCode: 201,
        },
        async () => {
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

          // Canonical lock order: safes -> customer
          await this.balanceService.lockSafes(tx, tenantId);
          let customerNameSnapshot = '';
          if (input.customerId) {
            await this.balanceService.lockCustomer(
              tx,
              tenantId,
              input.customerId,
            );
            const [customer] = await tx
              .select()
              .from(customers)
              .where(
                and(
                  eq(customers.tenantId, tenantId),
                  eq(customers.id, input.customerId),
                ),
              )
              .limit(1);
            if (!customer || !customer.isActive) {
              throw new BadRequestException('العميل غير موجود أو معطّل');
            }
            customerNameSnapshot = customer.name;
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

          const requiredStockByProduct = new Map<string, number>();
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
            unitPrice: number;
            lineTotal: number;
            unitCostSnapshot: number;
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
              if (!product.majorUnitLabel || !product.majorFactor || product.majorFactor < 2) {
                throw new BadRequestException(
                  `الصنف "${product.name}" لا يدعم الوحدة الكبرى`,
                );
              }
              unitFactor = product.majorFactor;
              unitLabelSnapshot = product.majorUnitLabel;
            }

            const baseQty = line.qty * unitFactor;
            const lineTotal = line.qty * line.unitPrice;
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

            requiredStockByProduct.set(
              product.id,
              (requiredStockByProduct.get(product.id) ?? 0) + baseQty,
            );

            preparedItems.push({
              productId: product.id,
              productNameSnapshot: product.name,
              productCompanySnapshot: product.company,
              unitType: line.unitType,
              unitLabelSnapshot,
              unitFactor,
              qty: line.qty,
              baseQty,
              unitPrice: line.unitPrice,
              lineTotal,
              unitCostSnapshot: parsePgBigInt(product.unitCost),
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

          const taxableAmount = subtotal - input.discountAmount;
          const taxRateBps = settings.taxEnabled ? settings.taxRateBps : 0;
          const taxAmount = settings.taxEnabled
            ? computeTaxAmount(taxableAmount, taxRateBps)
            : 0;
          const total = taxableAmount + taxAmount;
          const paidTotal = input.paidCash + input.paidWallet + input.paidCard;

          if (paidTotal > total) {
            throw new BadRequestException(
              'إجمالي المدفوع يتجاوز قيمة الفاتورة النهائية',
            );
          }

          const remainingAmount = total - paidTotal;
          if (remainingAmount > 0 && !input.customerId) {
            throw new BadRequestException('البيع الآجل يتطلب تحديد عميل');
          }

          // Atomic conditional stock decrements sorted by productId to avoid deadlocks
          for (const productId of uniqueProductIds) {
            const qtyNeeded = requiredStockByProduct.get(productId) ?? 0;
            if (qtyNeeded <= 0) continue;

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
              const name = productMap.get(productId)?.name ?? '';
              throw new BadRequestException(`المخزون غير كافٍ للصنف: ${name}`);
            }
          }

          // Atomic serial allocation
          const [serialRow] = await tx
            .update(tenantSettings)
            .set({
              nextInvoiceSerial: sql`${tenantSettings.nextInvoiceSerial} + 1`,
              updatedAt: new Date(),
            })
            .where(eq(tenantSettings.tenantId, tenantId))
            .returning({ nextSerial: tenantSettings.nextInvoiceSerial });

          const allocatedSerial = (serialRow?.nextSerial ?? 2) - 1;
          const invoiceNo = `INV-${String(allocatedSerial).padStart(6, '0')}`;

          const [insertedSale] = await tx
            .insert(sales)
            .values({
              tenantId,
              invoiceNo,
              customerId: input.customerId,
              customerNameSnapshot,
              date: input.date,
              subtotal,
              discountAmount: input.discountAmount,
              taxRateBps,
              taxAmount,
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
            .insert(saleItems)
            .values(
              preparedItems.map((item) => ({
                tenantId,
                saleId: insertedSale.id,
                ...item,
              })),
            )
            .returning();

          return {
            ...formatSaleRow(insertedSale),
            items: insertedItems.map((item) =>
              formatSaleItemRow(item, 0, showCost),
            ),
            returns: [],
          };
        },
      ),
    );
  }

  async cancelSale(
    tenantId: string,
    saleId: string,
    rawInput: unknown,
    auth: AuthContext,
  ): Promise<SaleDetailResponse> {
    const parsed = cancelRecordSchema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات إلغاء الفاتورة غير صالحة',
        errors: parsed.error.flatten(),
      });
    }

    const input: CancelRecordInput = parsed.data;
    const showCost = canViewCost(auth);

    return this.databaseService.withTenant(tenantId, async (tx) => {
      const [saleMeta] = await tx
        .select({ id: sales.id, customerId: sales.customerId })
        .from(sales)
        .where(and(eq(sales.tenantId, tenantId), eq(sales.id, saleId)))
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
      await this.balanceService.lockSale(tx, tenantId, saleId);

      const [sale] = await tx
        .select()
        .from(sales)
        .where(and(eq(sales.tenantId, tenantId), eq(sales.id, saleId)))
        .limit(1);

      if (!sale) {
        throw new NotFoundException('فاتورة البيع غير موجودة');
      }
      if (sale.cancelledAt !== null) {
        throw new BadRequestException('تم إلغاء هذه الفاتورة مسبقاً');
      }

      const activeReturns = await tx
        .select({ id: saleReturns.id })
        .from(saleReturns)
        .where(
          and(
            eq(saleReturns.tenantId, tenantId),
            eq(saleReturns.saleId, saleId),
            isNull(saleReturns.cancelledAt),
          ),
        )
        .limit(1);

      if (activeReturns.length > 0) {
        throw new BadRequestException(
          'لا يمكن إلغاء الفاتورة لوجود مرتجعات مرتبطة بها؛ ألغِ المرتجعات أولاً',
        );
      }

      const safeBalances = await this.balanceService.computeSafeBalances(
        tx,
        tenantId,
      );
      const paidCash = parsePgBigInt(sale.paidCash);
      const paidWallet = parsePgBigInt(sale.paidWallet);
      const paidCard = parsePgBigInt(sale.paidCard);

      if (
        safeBalances.cash < paidCash ||
        safeBalances.wallet < paidWallet ||
        safeBalances.card < paidCard
      ) {
        throw new BadRequestException(
          'لا يمكن إلغاء الفاتورة لأن رصيد إحدى الخزن الحالي غير كافٍ لرد المبلغ المقبوض',
        );
      }

      const remainingAmount = parsePgBigInt(sale.remainingAmount);
      if (remainingAmount > 0 && sale.customerId) {
        const customerBalance = await this.balanceService.computeCustomerBalance(
          tx,
          tenantId,
          sale.customerId,
        );
        if (customerBalance < remainingAmount) {
          throw new BadRequestException(
            'لا يمكن إلغاء الفاتورة لأن العميل سدد جزءاً من المديونية؛ ألغِ التحصيل أولاً',
          );
        }
      }

      const items = await tx
        .select()
        .from(saleItems)
        .where(
          and(eq(saleItems.tenantId, tenantId), eq(saleItems.saleId, saleId)),
        );

      const restoreByProduct = new Map<string, number>();
      for (const item of items) {
        restoreByProduct.set(
          item.productId,
          (restoreByProduct.get(item.productId) ?? 0) + item.baseQty,
        );
      }

      for (const productId of Array.from(restoreByProduct.keys()).sort()) {
        const qtyToRestore = restoreByProduct.get(productId) ?? 0;
        await tx
          .update(products)
          .set({
            stockQty: sql`${products.stockQty} + ${qtyToRestore}`,
            updatedAt: new Date(),
          })
          .where(
            and(eq(products.tenantId, tenantId), eq(products.id, productId)),
          );
      }

      await tx
        .update(sales)
        .set({
          cancelledAt: new Date(),
          cancelledByUserId: auth.userId,
          cancelReason: input.reason || null,
        })
        .where(and(eq(sales.tenantId, tenantId), eq(sales.id, saleId)));

      return this.loadSaleDetail(tx, tenantId, saleId, showCost);
    });
  }

  async emailSaleInvoice(
    tenantId: string,
    saleId: string,
    rawInput: unknown,
    auth: AuthContext,
  ): Promise<EmailDispatchResponse> {
    const parsed = sendInvoiceEmailSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'بيانات البريد الإلكتروني غير صالحة',
        errors: parsed.error.flatten(),
      });
    }

    const { saleDetail, settings } = await this.databaseService.withTenant(
      tenantId,
      async (tx) => {
        const detail = await this.loadSaleDetail(
          tx,
          tenantId,
          saleId,
          canViewCost(auth),
        );
        const tenantCfg = await this.balanceService.getTenantSettingsOrThrow(
          tx,
          tenantId,
        );
        return { saleDetail: detail, settings: tenantCfg };
      },
    );

    return this.notificationsService.sendSaleInvoiceEmail(
      tenantId,
      saleDetail,
      settings,
      parsed.data.to,
    );
  }

  private async loadSaleDetail(
    tx: TenantTransaction,
    tenantId: string,
    saleId: string,
    showCost: boolean,
  ): Promise<SaleDetailResponse> {
    const [sale] = await tx
      .select()
      .from(sales)
      .where(and(eq(sales.tenantId, tenantId), eq(sales.id, saleId)))
      .limit(1);

    if (!sale) {
      throw new NotFoundException('فاتورة البيع غير موجودة');
    }

    const items = await tx
      .select()
      .from(saleItems)
      .where(
        and(eq(saleItems.tenantId, tenantId), eq(saleItems.saleId, saleId)),
      )
      .orderBy(asc(saleItems.id));
    const linkedReturns = await tx
      .select()
      .from(saleReturns)
      .where(
        and(
          eq(saleReturns.tenantId, tenantId),
          eq(saleReturns.saleId, saleId),
        ),
      )
      .orderBy(desc(saleReturns.date), desc(saleReturns.createdAt));

    const returnIds = linkedReturns.map((r) => r.id);
    const returnItems =
      returnIds.length > 0
        ? await tx
            .select()
            .from(saleReturnItems)
            .where(
              and(
                eq(saleReturnItems.tenantId, tenantId),
                inArray(saleReturnItems.saleReturnId, returnIds),
              ),
            )
        : [];

    const activeReturnIds = new Set(
      linkedReturns.filter((r) => r.cancelledAt === null).map((r) => r.id),
    );
    const returnedQtyBySaleItem = new Map<string, number>();
    const itemsByReturnId = new Map<string, SaleReturnItemRow[]>();

    for (const ri of returnItems) {
      const list = itemsByReturnId.get(ri.saleReturnId) ?? [];
      list.push(ri);
      itemsByReturnId.set(ri.saleReturnId, list);

      if (ri.saleItemId && activeReturnIds.has(ri.saleReturnId)) {
        returnedQtyBySaleItem.set(
          ri.saleItemId,
          (returnedQtyBySaleItem.get(ri.saleItemId) ?? 0) + ri.qty,
        );
      }
    }

    return {
      ...formatSaleRow(sale),
      items: items.map((item) =>
        formatSaleItemRow(
          item,
          returnedQtyBySaleItem.get(item.id) ?? 0,
          showCost,
        ),
      ),
      returns: linkedReturns.map((ret) =>
        formatSaleReturnHeader(
          ret,
          sale.invoiceNo,
          itemsByReturnId.get(ret.id) ?? [],
          showCost,
        ),
      ),
    };
  }
}
