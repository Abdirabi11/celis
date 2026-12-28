import { Global, Inject, Module } from '@nestjs/common';

import type { AppConfig } from './env.js';
import type { DynamicModule } from '@nestjs/common';

export const APP_CONFIG = Symbol('APP_CONFIG');

/** Injects the validated {@link AppConfig}. */
export const InjectConfig = (): ParameterDecorator => Inject(APP_CONFIG);

/**
 * Global module that exposes the config validated at boot. The config is
 * passed in (not read here) so tests and scripts can supply their own.
 */
@Global()
@Module({})
export class ConfigModule {
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: ConfigModule,
      providers: [{ provide: APP_CONFIG, useValue: config }],
      exports: [APP_CONFIG],
    };
  }
}
