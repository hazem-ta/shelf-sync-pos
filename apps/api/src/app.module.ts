import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { CatalogModule } from './catalog/catalog.module';
import { DatabaseModule } from './database/database.module';
import { DomainModule } from './domain/domain.module';
import { HealthModule } from './health/health.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PartiesModule } from './parties/parties.module';
import { PurchasesModule } from './purchases/purchases.module';
import { ReportsModule } from './reports/reports.module';
import { ReturnsModule } from './returns/returns.module';
import { SafesModule } from './safes/safes.module';
import { SalesModule } from './sales/sales.module';
import { ShiftsModule } from './shifts/shifts.module';
import { StorageModule } from './storage/storage.module';
import { TenantsModule } from './tenants/tenants.module';

@Module({
  imports: [
    DatabaseModule,
    AuthModule,
    StorageModule,
    DomainModule,
    NotificationsModule,
    HealthModule,
    TenantsModule,
    CatalogModule,
    PartiesModule,
    SafesModule,
    SalesModule,
    PurchasesModule,
    ReturnsModule,
    ShiftsModule,
    ReportsModule,
  ],
})
export class AppModule {}
