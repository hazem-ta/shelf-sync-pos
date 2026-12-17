import { describe, expect, it } from 'vitest';
import {
  BUSINESS_PRESETS,
  PLAN_STATUSES,
  PLAN_TIERS,
  PRINT_FORMATS,
  SAFE_TYPES,
  USER_ROLES,
  businessPresetSchema,
  displayDate,
  formatDate,
  formatMoney,
  formatStockDisplay,
  healthResponseSchema,
  isFutureDate,
  isValidDateInput,
  isValidPhone,
  moneyInput,
  monthRange,
  normalizeDigits,
  normalizeName,
  normalizePhone,
  parseMoney,
  parseWholeQty,
  planStatusSchema,
  planTierSchema,
  printFormatSchema,
  safeTypeSchema,
  todayInput,
  userRoleSchema,
} from '../index';

describe('money helpers', () => {
  it('parses decimal amounts without floating-point drift', () => {
    expect(parseMoney('19.99')).toBe(1999);
    expect(parseMoney(19.99)).toBe(1999);
    expect(parseMoney('0.1')).toBe(10);
    expect(parseMoney('0.29')).toBe(29);
    expect(parseMoney('0')).toBe(0);
    expect(parseMoney('0.00')).toBe(0);
  });

  it('parses Arabic and Persian digits with Arabic decimal separator and commas', () => {
    expect(parseMoney('١٢٥٠٫٥')).toBe(125050);
    expect(parseMoney('١,٢٥٠٫٠٥')).toBe(125005);
    expect(parseMoney('۱۲۳٫۴۵')).toBe(12345);
    expect(parseMoney('  2,500.75  ')).toBe(250075);
  });

  it('rejects invalid monetary inputs and safe-integer overflows', () => {
    expect(parseMoney('')).toBeNull();
    expect(parseMoney('   ')).toBeNull();
    expect(parseMoney('-10')).toBeNull();
    expect(parseMoney(-10)).toBeNull();
    expect(parseMoney('10.123')).toBeNull();
    expect(parseMoney('.50')).toBeNull();
    expect(parseMoney('10.')).toBeNull();
    expect(parseMoney('abc')).toBeNull();
    expect(parseMoney(null)).toBeNull();
    expect(parseMoney(undefined)).toBeNull();
    expect(parseMoney(NaN)).toBeNull();
    expect(parseMoney(Infinity)).toBeNull();
    expect(parseMoney(true)).toBeNull();
    expect(parseMoney({})).toBeNull();
    expect(parseMoney('90071992547409.91')).toBe(9007199254740991);
    expect(parseMoney('90071992547409.92')).toBeNull();
    expect(parseMoney('99999999999999999')).toBeNull();
  });

  it('formats integer piastres for display and input fields', () => {
    expect(formatMoney(125050)).toBe('1,250.50 ج.م');
    expect(formatMoney(1999, '$')).toBe('19.99 $');
    expect(formatMoney(-500)).toBe('-5.00 ج.م');
    expect(formatMoney(0)).toBe('0.00 ج.م');

    expect(moneyInput(1999)).toBe('19.99');
    expect(moneyInput(5)).toBe('0.05');
    expect(moneyInput(0)).toBe('0.00');
  });
});

describe('quantity helpers', () => {
  it('normalizes Arabic and Persian digits to ASCII', () => {
    expect(normalizeDigits('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹')).toBe(
      '01234567890123456789',
    );
    expect(normalizeDigits(null)).toBe('');
    expect(normalizeDigits(undefined)).toBe('');
  });

  it('parses strictly whole integers and rejects fractions, negatives, and below-min values', () => {
    expect(parseWholeQty(1)).toBe(1);
    expect(parseWholeQty('25')).toBe(25);
    expect(parseWholeQty(' ١٢ ')).toBe(12);
    expect(parseWholeQty('0', { min: 0 })).toBe(0);
    expect(parseWholeQty(0, { min: 0 })).toBe(0);

    expect(parseWholeQty(1.5)).toBeNull();
    expect(parseWholeQty('1.5')).toBeNull();
    expect(parseWholeQty(-1)).toBeNull();
    expect(parseWholeQty('-1')).toBeNull();
    expect(parseWholeQty(0)).toBeNull();
    expect(parseWholeQty('0')).toBeNull();
    expect(parseWholeQty('')).toBeNull();
    expect(parseWholeQty('abc')).toBeNull();
    expect(parseWholeQty(null)).toBeNull();
    expect(parseWholeQty(undefined)).toBeNull();
    expect(parseWholeQty(NaN)).toBeNull();
  });

  it('formats single-unit and dual-unit stock displays', () => {
    expect(
      formatStockDisplay({
        stockQty: 15,
        minorUnitLabel: 'قطعة',
      }),
    ).toBe('15 قطعة');

    expect(
      formatStockDisplay({
        stockQty: 200,
        minorUnitLabel: 'متر',
        majorUnitLabel: 'رول',
        majorFactor: 100,
      }),
    ).toBe('2 رول');

    expect(
      formatStockDisplay({
        stockQty: 250,
        minorUnitLabel: 'متر',
        majorUnitLabel: 'رول',
        majorFactor: 100,
      }),
    ).toBe('2 رول + 50 متر');

    expect(
      formatStockDisplay({
        stockQty: 50,
        minorUnitLabel: 'متر',
        majorUnitLabel: 'رول',
        majorFactor: 100,
      }),
    ).toBe('50 متر');

    expect(
      formatStockDisplay({
        stockQty: 0,
        minorUnitLabel: 'متر',
        majorUnitLabel: 'رول',
        majorFactor: 100,
      }),
    ).toBe('0 متر');
  });
});

describe('phone helpers', () => {
  it('normalizes Egyptian prefixes, Arabic digits, and punctuation', () => {
    expect(normalizePhone('+201012345678')).toBe('01012345678');
    expect(normalizePhone('0020 101-234-5678')).toBe('01012345678');
    expect(normalizePhone('٠١٠ (١٢٣٤) ٥٦٧٨')).toBe('01012345678');
    expect(normalizePhone('+966501234567')).toBe('966501234567');
  });

  it('validates 7 to 15 digit phone numbers', () => {
    expect(isValidPhone('+201012345678')).toBe(true);
    expect(isValidPhone('1234567')).toBe(true);
    expect(isValidPhone('123456789012345')).toBe(true);

    expect(isValidPhone('123456')).toBe(false);
    expect(isValidPhone('1234567890123456')).toBe(false);
    expect(isValidPhone('010abc45678')).toBe(false);
    expect(isValidPhone('')).toBe(false);
    expect(isValidPhone(null)).toBe(false);
  });
});

describe('name helpers', () => {
  it('normalizes Arabic letter variants, tatweel, digits, whitespace, and case', () => {
    expect(normalizeName('أحمد  المصري')).toBe(normalizeName('احمد المصري'));
    expect(normalizeName('إبراهيم\u0640\u0640  مصطفى   ٣')).toBe(
      'ابراهيم مصطفي 3',
    );
    expect(normalizeName('شركة الإيمان')).toBe('شركه الايمان');
    expect(normalizeName('  Alice   Smith  ')).toBe('alice smith');
    expect(normalizeName(null)).toBe('');
  });
});

describe('date helpers', () => {
  it('formats dates and computes month ranges in local calendar time', () => {
    const sample = new Date(2026, 2, 5);
    expect(formatDate(sample)).toBe('2026-03-05');
    expect(todayInput(sample)).toBe('2026-03-05');
    expect(monthRange(new Date(2026, 1, 15))).toEqual({
      from: '2026-02-01',
      to: '2026-02-28',
    });
    expect(monthRange(new Date(2024, 1, 15))).toEqual({
      from: '2024-02-01',
      to: '2024-02-29',
    });
  });

  it('validates Gregorian YYYY-MM-DD calendar dates strictly', () => {
    expect(isValidDateInput('2026-02-29')).toBe(false);
    expect(isValidDateInput('2024-02-29')).toBe(true);
    expect(isValidDateInput('2026-04-31')).toBe(false);
    expect(isValidDateInput('2026-13-01')).toBe(false);
    expect(isValidDateInput('2026-03-15')).toBe(true);
    expect(isValidDateInput('2026/03/15')).toBe(false);
    expect(isValidDateInput(null)).toBe(false);
  });

  it('detects future dates and formats display dates', () => {
    expect(isFutureDate('2099-01-01')).toBe(true);
    expect(isFutureDate('2000-01-01')).toBe(false);
    expect(isFutureDate(todayInput())).toBe(false);
    expect(isFutureDate('2026-02-29')).toBe(false);

    expect(displayDate('2026-03-05')).toBe('05/03/2026');
    expect(displayDate(new Date(2026, 2, 5))).toBe('05/03/2026');
    expect(displayDate(null)).toBe('');
    expect(displayDate('invalid')).toBe('');
  });
});

describe('domain enums and schemas', () => {
  it('validates enum schemas and health response schema', () => {
    expect(USER_ROLES).toEqual(['owner', 'manager', 'cashier']);
    expect(PLAN_TIERS).toEqual(['free', 'starter', 'pro']);
    expect(PLAN_STATUSES).toEqual(['trial', 'active', 'suspended']);
    expect(SAFE_TYPES).toEqual(['cash', 'wallet', 'card']);
    expect(BUSINESS_PRESETS).toEqual([
      'general_retail',
      'electrical_hardware',
      'mini_market',
      'clothing_footwear',
      'wholesale_distribution',
    ]);
    expect(PRINT_FORMATS).toEqual(['a4', 'thermal_80mm']);

    expect(userRoleSchema.parse('owner')).toBe('owner');
    expect(planTierSchema.parse('pro')).toBe('pro');
    expect(planStatusSchema.parse('active')).toBe('active');
    expect(safeTypeSchema.parse('wallet')).toBe('wallet');
    expect(businessPresetSchema.parse('electrical_hardware')).toBe(
      'electrical_hardware',
    );
    expect(printFormatSchema.parse('thermal_80mm')).toBe('thermal_80mm');

    expect(
      healthResponseSchema.parse({
        status: 'ok',
        service: 'api',
        db: 'connected',
        timestamp: '2026-12-17T22:00:00.000Z',
      }),
    ).toEqual({
      status: 'ok',
      service: 'api',
      db: 'connected',
      timestamp: '2026-12-17T22:00:00.000Z',
    });

    expect(() => userRoleSchema.parse('admin')).toThrow();
  });
});
