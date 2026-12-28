import { describe, expect, it } from 'vitest';
import {
  computeBaseUnitCost,
  computeProportionalShare,
  computeTaxAmount,
  createPurchaseReturnSchema,
  createPurchaseSchema,
  createSaleReturnSchema,
  createSaleSchema,
  partyStatementEntrySchema,
  sendInvoiceEmailSchema,
  sendLowStockAlertSchema,
} from '../index';

describe('phase 3 integer math helpers', () => {
  it('computes VAT tax amounts using half-up integer rounding', () => {
    expect(computeTaxAmount(10000, 1400)).toBe(1400);
    expect(computeTaxAmount(0, 1400)).toBe(0);
    expect(computeTaxAmount(10000, 0)).toBe(0);
    // 333 * 1400 / 10000 = 46.62 -> 47
    expect(computeTaxAmount(333, 1400)).toBe(47);
    expect(() => computeTaxAmount(-10, 1400)).toThrow(RangeError);
  });

  it('computes base unit cost and proportional shares safely', () => {
    expect(computeBaseUnitCost(12000, 12)).toBe(1000);
    expect(computeBaseUnitCost(1000, 3)).toBe(333);
    expect(() => computeBaseUnitCost(1000, 0)).toThrow(RangeError);

    expect(computeProportionalShare(1000, 3000, 300)).toBe(100);
    expect(computeProportionalShare(0, 3000, 300)).toBe(0);
    expect(computeProportionalShare(1000, 0, 300)).toBe(0);
    expect(() => computeProportionalShare(-1, 100, 10)).toThrow(RangeError);
  });
});

describe('phase 3 transaction schemas', () => {
  const uuidA = '11111111-1111-4111-8111-111111111111';
  const uuidB = '22222222-2222-4222-8222-222222222222';

  it('validates sales and rejects empty items or fractional quantities', () => {
    const sale = createSaleSchema.parse({
      customerId: '',
      date: '2026-12-01',
      items: [{ productId: uuidA, unitType: 'minor', qty: 2, unitPrice: 5000 }],
      paidCash: 10000,
    });
    expect(sale.customerId).toBeNull();
    expect(sale.discountAmount).toBe(0);
    expect(sale.paidWallet).toBe(0);

    expect(() =>
      createSaleSchema.parse({
        date: '2026-12-01',
        items: [],
      }),
    ).toThrow();

    expect(() =>
      createSaleSchema.parse({
        date: '2026-12-01',
        items: [
          { productId: uuidA, unitType: 'minor', qty: 1.5, unitPrice: 5000 },
        ],
      }),
    ).toThrow();

    expect(() =>
      createSaleSchema.parse({
        date: '2026-12-01',
        items: [
          { productId: uuidA, unitType: 'minor', qty: 0, unitPrice: 5000 },
        ],
      }),
    ).toThrow();
  });

  it('validates purchases and return discriminated unions', () => {
    const purchase = createPurchaseSchema.parse({
      supplierId: uuidA,
      supplierInvoiceRef: 'SUP-99',
      date: '2026-12-01',
      items: [{ productId: uuidB, unitType: 'major', qty: 3, unitCost: 25000 }],
    });
    expect(purchase.paidCash).toBe(0);
    expect(purchase.supplierInvoiceRef).toBe('SUP-99');

    const saleRetInv = createSaleReturnSchema.parse({
      mode: 'invoice',
      saleId: uuidA,
      date: '2026-12-02',
      items: [{ saleItemId: uuidB, qty: 1 }],
      refundSafeType: '',
    });
    expect(saleRetInv.refundSafeType).toBeNull();

    const saleRetAcc = createSaleReturnSchema.parse({
      mode: 'account',
      customerId: uuidA,
      date: '2026-12-02',
      items: [
        { productId: uuidB, unitType: 'minor', qty: 2, unitPrice: 3000 },
      ],
    });
    expect(saleRetAcc.mode).toBe('account');

    expect(() =>
      createSaleReturnSchema.parse({
        mode: 'account',
        date: '2026-12-02',
        items: [
          { productId: uuidB, unitType: 'minor', qty: 1, unitPrice: 3000 },
        ],
      }),
    ).toThrow();

    const purRetInv = createPurchaseReturnSchema.parse({
      mode: 'invoice',
      purchaseId: uuidA,
      date: '2026-12-02',
      items: [{ purchaseItemId: uuidB, qty: 1 }],
    });
    expect(purRetInv.mode).toBe('invoice');
  });

  it('validates email notification payloads and extended statement entry types', () => {
    expect(sendInvoiceEmailSchema.parse({ to: 'owner@shop.com' }).to).toBe(
      'owner@shop.com',
    );
    expect(() => sendLowStockAlertSchema.parse({ to: 'not-an-email' })).toThrow();

    for (const type of [
      'opening_balance',
      'payment',
      'sale',
      'purchase',
      'sale_return',
      'purchase_return',
    ] as const) {
      expect(
        partyStatementEntrySchema.parse({
          id: 'row-1',
          type,
          date: '2026-12-01',
          createdAt: '2026-12-01T10:00:00.000Z',
          description: 'وصف',
          safeType: null,
          debit: 0,
          credit: 0,
          runningBalance: 0,
          cancelledAt: null,
          cancelReason: null,
        }).type,
      ).toBe(type);
    }
  });
});
