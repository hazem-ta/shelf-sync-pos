import { SetMetadata } from '@nestjs/common';
import type { PosPermission } from '@shelf-sync/shared';

export const PERMISSIONS_KEY = 'required_permissions';

export const RequirePermissions = (...permissions: PosPermission[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);
