import { Global, Module } from '@nestjs/common';
import { ClerkAuthGuard } from './clerk-auth.guard';
import { PermissionsGuard } from './permissions.guard';
import { RateLimitGuard } from './rate-limit.guard';

@Global()
@Module({
  providers: [ClerkAuthGuard, PermissionsGuard, RateLimitGuard],
  exports: [ClerkAuthGuard, PermissionsGuard, RateLimitGuard],
})
export class AuthModule {}
