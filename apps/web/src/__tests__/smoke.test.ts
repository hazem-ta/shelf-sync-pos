import {
  BUSINESS_PRESET_DEFINITIONS,
  completeOnboardingSchema,
  formatMoney,
  parseWholeQty,
  resolvePermissions,
} from '@shelf-sync/shared';
import { describe, expect, it } from 'vitest';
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
});
