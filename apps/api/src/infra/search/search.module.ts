import { Global, Inject, Module } from '@nestjs/common';
import { Meilisearch } from 'meilisearch';

import { APP_CONFIG } from '../../config/config.module.js';

import type { AppConfig } from '../../config/env.js';

/** Injection token for the Meilisearch client. */
export const MEILI = Symbol('MEILI');

export const InjectMeili = (): ParameterDecorator => Inject(MEILI);

@Global()
@Module({
  providers: [
    {
      provide: MEILI,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) =>
        new Meilisearch({ host: config.meili.host, apiKey: config.meili.apiKey, timeout: 5_000 }),
    },
  ],
  exports: [MEILI],
})
export class SearchClientModule {}
