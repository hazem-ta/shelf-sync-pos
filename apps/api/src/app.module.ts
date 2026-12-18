import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { DatabaseModule } from './database/database.module';
import { HealthModule } from './health/health.module';
import { TenantsModule } from './tenants/tenants.module';

@Module({
  imports: [DatabaseModule, AuthModule, HealthModule, TenantsModule],
})
export class AppModule {}
