import type { UserRole } from './enums';

export const POS_PERMISSIONS = [
  'pos:sell',
  'catalog:read',
  'catalog:manage',
  'purchases:manage',
  'returns:manage',
  'parties:read',
  'parties:manage',
  'safes:expenses',
  'safes:manage',
  'reports:operational',
  'reports:profit',
  'settings:manage',
] as const;

export type PosPermission = (typeof POS_PERMISSIONS)[number];

export const ROLE_PERMISSIONS: Record<UserRole, readonly PosPermission[]> = {
  owner: POS_PERMISSIONS,
  manager: [
    'pos:sell',
    'catalog:read',
    'catalog:manage',
    'purchases:manage',
    'returns:manage',
    'parties:read',
    'parties:manage',
    'safes:expenses',
    'reports:operational',
  ],
  cashier: ['pos:sell', 'catalog:read', 'parties:read'],
};

/**
 * Normalizes Clerk organization role strings (e.g. `org:owner`, `org:admin`, `org:manager`, `org:cashier`, `org:member`)
 * into our canonical POS role.
 */
export function normalizeClerkRole(rawRole: string | null | undefined): UserRole {
  const clean = String(rawRole ?? '')
    .trim()
    .toLowerCase()
    .replace(/^org:/, '');

  if (clean === 'owner' || clean === 'admin') {
    return 'owner';
  }
  if (clean === 'manager') {
    return 'manager';
  }
  return 'cashier';
}

/**
 * Resolves effective POS permissions from Clerk JWT permissions + normalized role fallback.
 */
export function resolvePermissions(
  role: UserRole,
  explicitPermissions?: readonly string[],
): Set<PosPermission> {
  const validSet = new Set<string>(POS_PERMISSIONS);
  const resolved = new Set<PosPermission>();

  if (explicitPermissions && explicitPermissions.length > 0) {
    for (const perm of explicitPermissions) {
      const normalized = perm.replace(/^org:/, '');
      if (validSet.has(normalized)) {
        resolved.add(normalized as PosPermission);
      }
    }
  }

  if (resolved.size === 0) {
    for (const perm of ROLE_PERMISSIONS[role]) {
      resolved.add(perm);
    }
  }

  return resolved;
}
