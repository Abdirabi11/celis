import { S3Client } from '@aws-sdk/client-s3';
import { Global, Inject, Injectable, Module } from '@nestjs/common';

import { APP_CONFIG } from '../../config/config.module.js';

import type { AppConfig } from '../../config/env.js';
import type { OnApplicationShutdown } from '@nestjs/common';

/** Injection token for the S3 client (Cloudflare R2 in production, MinIO locally). */
export const S3 = Symbol('S3');

export const InjectS3 = (): ParameterDecorator => Inject(S3);

export function createS3Client(config: Pick<AppConfig, 's3'>): S3Client {
  return new S3Client({
    endpoint: config.s3.endpoint,
    region: config.s3.region,
    forcePathStyle: config.s3.forcePathStyle,
    credentials: {
      accessKeyId: config.s3.accessKeyId,
      secretAccessKey: config.s3.secretAccessKey,
    },
  });
}

@Injectable()
class S3Lifecycle implements OnApplicationShutdown {
  constructor(@InjectS3() private readonly s3: S3Client) {}

  onApplicationShutdown(): void {
    this.s3.destroy();
  }
}

@Global()
@Module({
  providers: [{ provide: S3, inject: [APP_CONFIG], useFactory: createS3Client }, S3Lifecycle],
  exports: [S3],
})
export class StorageModule {}
