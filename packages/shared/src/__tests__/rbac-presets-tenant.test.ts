import { describe, expect, it } from 'vitest';
import {
  BUSINESS_PRESETS,
  BUSINESS_PRESET_DEFINITIONS,
  POS_PERMISSIONS,
  ROLE_PERMISSIONS,
  completeOnboardingSchema,
  normalizeClerkRole,
  resolvePermissions,
  updateTenantSettingsSchema,
} from '../index';

describe('RBAC helpers', () => {
  it('normalizes Clerk organization role strings to canonical POS roles', () => {
    expect(normalizeClerkRole('org:owner')).toBe('owner');
    expect(normalizeClerkRole('org:admin')).toBe('owner');
    expect(normalizeClerkRole('owner')).toBe('owner');
    expect(normalizeClerkRole('org:manager')).toBe('manager');
    expect(normalizeClerkRole('manager')).toBe('manager');
    expect(normalizeClerkRole('org:cashier')).toBe('cashier');
    expect(normalizeClerkRole('org:member')).toBe('cashier');
    expect(normalizeClerkRole(null)).toBe('cashier');
    expect(normalizeClerkRole(undefined)).toBe('cashier');
  });

  it('resolves explicit Clerk permissions and falls back to role matrix when empty', () => {
    const explicit = resolvePermissions('cashier', [
      'org:pos:sell',
      'parties:read',
      'unknown:perm',
    ]);
    expect(explicit.has('pos:sell')).toBe(true);
    expect(explicit.has('parties:read')).toBe(true);
    expect(explicit.size).toBe(2);

    const ownerFallback = resolvePermissions('owner');
    expect(ownerFallback.size).toBe(POS_PERMISSIONS.length);

    const managerFallback = resolvePermissions('manager', ['not:real']);
    expect(managerFallback.has('purchases:manage')).toBe(true);
    expect(managerFallback.has('reports:profit')).toBe(false);
    expect(managerFallback.has('settings:manage')).toBe(false);
    expect(managerFallback.size).toBe(ROLE_PERMISSIONS.manager.length);
  });
});

describe('business preset definitions', () => {
  it('provides complete Arabic metadata and default units for every preset', () => {
    for (const presetId of BUSINESS_PRESETS) {
      const def = BUSINESS_PRESET_DEFINITIONS[presetId];
      expect(def).toBeDefined();
      expect(def.id).toBe(presetId);
      expect(def.labelAr.length).toBeGreaterThan(2);
      expect(def.defaultUnits.length).toBeGreaterThan(0);
      expect(def.defaultCategories.length).toBeGreaterThan(0);
    }
  });
});

describe('tenant onboarding and settings schemas', () => {
  it('applies defaults and validates onboarding input', () => {
    const parsed = completeOnboardingSchema.parse({
      shopName: 'متجر النور للكهرباء',
    });

    expect(parsed.shopName).toBe('متجر النور للكهرباء');
    expect(parsed.businessPreset).toBe('general_retail');
    expect(parsed.timezone).toBe('Africa/Cairo');
    expect(parsed.currencyCode).toBe('EGP');
    expect(parsed.currencyLabel).toBe('ج.م');
    expect(parsed.printFormat).toBe('a4');
    expect(parsed.taxEnabled).toBe(false);
    expect(parsed.taxRateBps).toBe(0);

    expect(() => completeOnboardingSchema.parse({ shopName: 'أ' })).toThrow();
    expect(() =>
      completeOnboardingSchema.parse({
        shopName: 'متجر',
        taxRateBps: 5001,
      }),
    ).toThrow();
  });

  it('allows partial updates via updateTenantSettingsSchema', () => {
    const patch = updateTenantSettingsSchema.parse({
      printFormat: 'thermal_80mm',
      taxEnabled: true,
      taxRateBps: 1400,
    });
    expect(patch.printFormat).toBe('thermal_80mm');
    expect(patch.taxEnabled).toBe(true);
    expect(patch.taxRateBps).toBe(1400);
  });
});
