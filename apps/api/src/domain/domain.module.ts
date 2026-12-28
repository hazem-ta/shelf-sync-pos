import { Global, Module } from '@nestjs/common';
import { BalanceService } from './balance.service';
import { IdempotencyService } from './idempotency.service';
import { ReconciliationController } from './reconciliation.controller';

@Global()
@Module({
  controllers: [ReconciliationController],
  providers: [BalanceService, IdempotencyService],
  exports: [BalanceService, IdempotencyService],
})
export class DomainModule {}
