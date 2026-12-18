import {
  BUSINESS_PRESET_DEFINITIONS,
  completeOnboardingSchema,
  DEFAULT_EXPENSE_CATEGORIES,
  formatMoney,
  moneyInput,
  parseMoney,
  parseWholeQty,
  resolvePermissions,
  todayInputInTz,
} from '@shelf-sync/shared';
import { describe, expect, it } from 'vitest';
import { createIdempotencyKey } from '@/lib/api';
import { cn } from '@/lib/utils';

describe('web smoke test', () => {
  it('merges Tailwind classes with cn()', () => {
    expect(cn('px-2 py-1', 'px-4')).toBe('py-1 px-4');
  });

  it('imports domain helpers, presets, RBAC, and schemas from @shelf-sync/shared', () => {
    expect(formatMoney(12550)).toContain('125.5');
    expect(parseWholeQty(5)).toBe(5);
    expect(BUSINESS_PRESET_DEFINITIONS.electrical_hardware.labelAr).toContain(
      'كهربائية',
    );
    expect(resolvePermissions('cashier').has('pos:sell')).toBe(true);
    expect(resolvePermissions('cashier').has('reports:profit')).toBe(false);
    expect(
      completeOnboardingSchema.parse({ shopName: 'متجر النور' }).timezone,
    ).toBe('Africa/Cairo');
  });

  it('provides Phase 2 idempotency keys, money round-trips, and expense defaults', () => {
    const key1 = createIdempotencyKey();
    const key2 = createIdempotencyKey();
    expect(key1.length).toBeGreaterThan(10);
    expect(key1).not.toBe(key2);

    const parsed = parseMoney('1,250.75');
    expect(parsed).toBe(125075);
    expect(moneyInput(parsed!)).toBe('1250.75');
    expect(todayInputInTz('Africa/Cairo')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(DEFAULT_EXPENSE_CATEGORIES.length).toBeGreaterThan(0);
  });
});
