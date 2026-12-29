import { Global, Module } from '@nestjs/common';

import { IdempotencyGuard } from './idempotency.guard.js';
import { IdempotencyInterceptor } from './idempotency.interceptor.js';
import { IdempotencyStore } from './idempotency.store.js';

/** Guard and interceptor are registered globally in AppModule. */
@Global()
@Module({
  providers: [IdempotencyStore, IdempotencyGuard, IdempotencyInterceptor],
  exports: [IdempotencyGuard, IdempotencyInterceptor],
})
export class IdempotencyModule {}
