import { Global, Module } from '@nestjs/common';
import { Registry } from '@prometheus-io/client';

import { MetricsController } from './metrics.controller.js';

/**
 * Prometheus metrics of this process. Modules inject `Registry` and register
 * their own. One registry per application, so tests do not share counters.
 */
@Global()
@Module({
  controllers: [MetricsController],
  providers: [{ provide: Registry, useFactory: () => new Registry() }],
  exports: [Registry],
})
export class MetricsModule {}
