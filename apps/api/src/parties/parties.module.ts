import { Module } from '@nestjs/common';
import { TenantsModule } from '../tenants/tenants.module';
import { CustomersController } from './customers.controller';
import { PartiesService } from './parties.service';
import { SuppliersController } from './suppliers.controller';

@Module({
  imports: [TenantsModule],
  controllers: [CustomersController, SuppliersController],
  providers: [PartiesService],
  exports: [PartiesService],
})
export class PartiesModule {}
