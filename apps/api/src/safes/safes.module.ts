import { Module } from '@nestjs/common';
import { TenantsModule } from '../tenants/tenants.module';
import { SafesController } from './safes.controller';
import { SafesService } from './safes.service';

@Module({
  imports: [TenantsModule],
  controllers: [SafesController],
  providers: [SafesService],
  exports: [SafesService],
})
export class SafesModule {}
