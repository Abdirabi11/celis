import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  NotFound,
  NoSuchKey,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Injectable } from '@nestjs/common';

import { InjectConfig } from '../../config/config.module.js';

import { createS3Client, InjectS3 } from './s3.client.js';

import type { AppConfig } from '../../config/env.js';
import type { S3Client } from '@aws-sdk/client-s3';

/** Variant keys contain a hash of their content, so a URL never changes meaning. */
export const IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable';

export interface PresignedUpload {
  url: string;
  headers: Record<string, string>;
}

/**
 * The two media buckets: `originals` (private: uploads as received) and
 * `public` (variants, behind the CDN).
 */
@Injectable()
export class ObjectStorage {
  private readonly originals: string;
  private readonly public: string;
  /** Same storage under the address clients use. Only signs URLs; never connects. */
  private readonly presigner: S3Client;

  constructor(
    @InjectS3() private readonly s3: S3Client,
    @InjectConfig() config: AppConfig,
  ) {
    this.originals = config.s3.buckets.originals;
    this.public = config.s3.buckets.public;
    this.presigner = createS3Client({ s3: { ...config.s3, endpoint: config.s3.presignEndpoint } });
  }

  /** A URL that accepts one PUT of exactly this size and type. Signed offline: no request is made. */
  async presignOriginalUpload(
    key: string,
    file: { bytes: number; contentType: string },
    expiresInSec: number,
  ): Promise<PresignedUpload> {
    const url = await getSignedUrl(
      this.presigner,
      new PutObjectCommand({
        Bucket: this.originals,
        Key: key,
        ContentLength: file.bytes,
        ContentType: file.contentType,
      }),
      {
        expiresIn: expiresInSec,
        // Not signed unless asked for; signing them pins the size and type.
        signableHeaders: new Set(['host', 'content-length', 'content-type']),
      },
    );
    return { url, headers: { 'Content-Type': file.contentType } };
  }

  /** Size of an uploaded original; null when it does not exist. */
  async originalSize(key: string): Promise<number | null> {
    try {
      const head = await this.s3.send(new HeadObjectCommand({ Bucket: this.originals, Key: key }));
      return head.ContentLength ?? 0;
    } catch (error) {
      if (error instanceof NotFound) return null;
      throw error;
    }
  }

  /** The original's bytes; null when it does not exist or is larger than `maxBytes`. */
  async readOriginal(key: string, maxBytes: number): Promise<Buffer | null> {
    try {
      const object = await this.s3.send(
        new GetObjectCommand({
          Bucket: this.originals,
          Key: key,
          Range: `bytes=0-${String(maxBytes)}`,
        }),
      );
      const bytes = await object.Body?.transformToByteArray();
      return bytes && bytes.length <= maxBytes ? Buffer.from(bytes) : null;
    } catch (error) {
      if (error instanceof NoSuchKey || error instanceof NotFound) return null;
      throw error;
    }
  }

  async deleteOriginal(key: string): Promise<void> {
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.originals, Key: key }));
  }

  async putPublic(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.public,
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: IMMUTABLE_CACHE_CONTROL,
      }),
    );
  }

  /** Deletes everything under a prefix, including leftovers of interrupted jobs. */
  async deletePublicPrefix(prefix: string): Promise<void> {
    for (;;) {
      const page = await this.s3.send(
        new ListObjectsV2Command({ Bucket: this.public, Prefix: prefix }),
      );
      const keys = (page.Contents ?? []).flatMap(({ Key }) => (Key === undefined ? [] : [{ Key }]));
      if (keys.length === 0) return;
      const result = await this.s3.send(
        new DeleteObjectsCommand({ Bucket: this.public, Delete: { Objects: keys, Quiet: true } }),
      );
      const failed = result.Errors?.[0];
      if (failed)
        throw new Error(`Could not delete ${failed.Key ?? prefix}: ${failed.Code ?? '?'}`);
    }
  }
}
