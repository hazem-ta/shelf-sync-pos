import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { CatalogModule } from './catalog/catalog.module';
import { DatabaseModule } from './database/database.module';
import { DomainModule } from './domain/domain.module';
import { HealthModule } from './health/health.module';
import { PartiesModule } from './parties/parties.module';
import { SafesModule } from './safes/safes.module';
import { StorageModule } from './storage/storage.module';
import { TenantsModule } from './tenants/tenants.module';

@Module({
  imports: [
    DatabaseModule,
    AuthModule,
    StorageModule,
    DomainModule,
    HealthModule,
    TenantsModule,
    CatalogModule,
    PartiesModule,
    SafesModule,
  ],
})
export class AppModule {}
