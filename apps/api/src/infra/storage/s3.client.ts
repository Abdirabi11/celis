import { S3Client } from '@aws-sdk/client-s3';
import { Inject } from '@nestjs/common';

import type { AppConfig } from '../../config/env.js';

/** Injection token for the S3 client (Cloudflare R2 in production, MinIO locally). */
export const S3 = Symbol('S3');

export const InjectS3 = (): ParameterDecorator => Inject(S3);

export function createS3Client(config: Pick<AppConfig, 's3'>): S3Client {
  return new S3Client({
    endpoint: config.s3.endpoint,
    region: config.s3.region,
    forcePathStyle: config.s3.forcePathStyle,
    // The SDK's default CRC32 headers would end up inside presigned URLs, and R2 does not need them.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    credentials: {
      accessKeyId: config.s3.accessKeyId,
      secretAccessKey: config.s3.secretAccessKey,
    },
  });
}
