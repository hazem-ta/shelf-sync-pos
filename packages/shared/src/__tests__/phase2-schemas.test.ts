import { describe, expect, it } from 'vitest';
import {
  createExpenseSchema,
  createPartyPaymentSchema,
  createPartySchema,
  createProductSchema,
  createSafeTransferSchema,
  isFutureDate,
  isValidTimeZone,
  submitOpeningStockSchema,
  todayInputInTz,
  updateSafeOpeningBalancesSchema,
} from '../index';

describe('timezone-aware date helpers', () => {
  it('validates IANA timezones and formats YYYY-MM-DD in target timezone', () => {
    expect(isValidTimeZone('Africa/Cairo')).toBe(true);
    expect(isValidTimeZone('Asia/Riyadh')).toBe(true);
    expect(isValidTimeZone('Invalid/Zone_99')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);

    const instant = new Date('2026-06-15T22:30:00.000Z');
    // Cairo is UTC+3 in June (DST) or UTC+2 -> next day 2026-06-16; UTC is 2026-06-15
    expect(todayInputInTz('UTC', instant)).toBe('2026-06-15');
    expect(todayInputInTz('Asia/Riyadh', instant)).toBe('2026-06-16');

    expect(isFutureDate('2099-01-01', 'Africa/Cairo')).toBe(true);
    expect(isFutureDate('2000-01-01', 'Africa/Cairo')).toBe(false);
    expect(isFutureDate(todayInputInTz('Africa/Cairo'), 'Africa/Cairo')).toBe(
      false,
    );
  });
});

describe('catalog schemas', () => {
  it('validates single-unit and dual-unit product definitions', () => {
    const single = createProductSchema.parse({
      name: 'مفتاح كهرباء 10 أمبير',
      minorUnitLabel: 'قطعة',
      minorSellPrice: 2500,
    });
    expect(single.majorUnitLabel).toBeNull();
    expect(single.majorFactor).toBeNull();

    const dual = createProductSchema.parse({
      name: 'سلك نحاس 2 مم',
      minorUnitLabel: 'متر',
      majorUnitLabel: 'لفة',
      majorFactor: 100,
      minorSellPrice: 1200,
      majorSellPrice: 115000,
      unitCost: 900,
    });
    expect(dual.majorFactor).toBe(100);
    expect(dual.majorSellPrice).toBe(115000);
  });

  it('rejects invalid dual-unit combinations and negative prices', () => {
    expect(() =>
      createProductSchema.parse({
        name: 'سلك',
        minorUnitLabel: 'متر',
        majorUnitLabel: 'لفة',
        majorFactor: 1,
        minorSellPrice: 100,
      }),
    ).toThrow();

    expect(() =>
      createProductSchema.parse({
        name: 'سلك',
        minorUnitLabel: 'قطعة',
        majorUnitLabel: 'قطعة',
        majorFactor: 10,
        minorSellPrice: 100,
      }),
    ).toThrow();

    expect(() =>
      createProductSchema.parse({
        name: 'سلك',
        minorUnitLabel: 'متر',
        majorFactor: 10,
        minorSellPrice: 100,
      }),
    ).toThrow();

    expect(() =>
      createProductSchema.parse({
        name: 'سلك',
        minorUnitLabel: 'متر',
        minorSellPrice: -10,
      }),
    ).toThrow();
  });

  it('validates opening stock items with integer qty >= 0 and integer cost', () => {
    const parsed = submitOpeningStockSchema.parse({
      items: [
        {
          productId: '11111111-1111-4111-8111-111111111111',
          baseQty: 0,
          unitCost: 1500,
        },
      ],
    });
    expect(parsed.items).toHaveLength(1);

    expect(() => submitOpeningStockSchema.parse({ items: [] })).toThrow();
    expect(() =>
      submitOpeningStockSchema.parse({
        items: [
          {
            productId: '11111111-1111-4111-8111-111111111111',
            baseQty: 1.5,
            unitCost: 100,
          },
        ],
      }),
    ).toThrow();
  });
});

describe('parties & safes schemas', () => {
  it('validates party creation, phone format, and positive payments', () => {
    const party = createPartySchema.parse({
      name: 'شركة النور للتوريدات',
      phone: '+201012345678',
      openingBalance: 50000,
    });
    expect(party.openingBalance).toBe(50000);

    expect(() =>
      createPartySchema.parse({
        name: 'عميل',
        phone: '123',
      }),
    ).toThrow();

    const payment = createPartyPaymentSchema.parse({
      safeType: 'cash',
      amount: 25000,
      date: '2026-06-15',
    });
    expect(payment.amount).toBe(25000);

    expect(() =>
      createPartyPaymentSchema.parse({
        safeType: 'cash',
        amount: 0,
        date: '2026-06-15',
      }),
    ).toThrow();
  });

  it('rejects self-transfers and negative safe balances', () => {
    expect(() =>
      createSafeTransferSchema.parse({
        fromSafeType: 'cash',
        toSafeType: 'cash',
        amount: 1000,
        date: '2026-06-15',
      }),
    ).toThrow();

    expect(
      createExpenseSchema.parse({
        safeType: 'wallet',
        category: 'إيجار',
        amount: 150000,
        date: '2026-06-15',
      }).category,
    ).toBe('إيجار');

    expect(() =>
      updateSafeOpeningBalancesSchema.parse({
        openingCashBalance: -1,
        openingWalletBalance: 0,
        openingCardBalance: 0,
        cardSafeEnabled: false,
      }),
    ).toThrow();
  });
});
