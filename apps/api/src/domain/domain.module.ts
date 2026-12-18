import { Global, Module } from '@nestjs/common';
import { BalanceService } from './balance.service';
import { IdempotencyService } from './idempotency.service';

@Global()
@Module({
  providers: [BalanceService, IdempotencyService],
  exports: [BalanceService, IdempotencyService],
})
export class DomainModule {}
