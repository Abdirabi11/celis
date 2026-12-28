import { Global, Injectable, Module } from '@nestjs/common';

import { APP_CONFIG } from '../../config/config.module.js';

import { ObjectStorage } from './object-storage.js';
import { createS3Client, InjectS3, S3 } from './s3.client.js';

import type { S3Client } from '@aws-sdk/client-s3';
import type { OnApplicationShutdown } from '@nestjs/common';

export { createS3Client, InjectS3, S3 };

@Injectable()
class S3Lifecycle implements OnApplicationShutdown {
  constructor(@InjectS3() private readonly s3: S3Client) {}

  onApplicationShutdown(): void {
    this.s3.destroy();
  }
}

@Global()
@Module({
  providers: [
    { provide: S3, inject: [APP_CONFIG], useFactory: createS3Client },
    S3Lifecycle,
    ObjectStorage,
  ],
  exports: [S3, ObjectStorage],
})
export class StorageModule {}
