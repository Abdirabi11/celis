import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';

import { ERROR_CODES, UPLOAD_KINDS, UPLOAD_URL_TTL_SEC } from '@celis/contracts';
import type {
  ImageVariants,
  Media,
  MediaRejectionReason,
  UploadKind,
  UploadUrlBody,
  UploadUrlResponse,
} from '@celis/contracts';

import { AppError } from '../../common/errors/app-error.js';
import { uuidv7 } from '../../common/ids/uuidv7.js';
import {
  consumeRateLimits,
  RATE_LIMIT_POLICIES,
  RateLimitStore,
} from '../../common/rate-limit/index.js';
import { InjectConfig } from '../../config/config.module.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { QUEUES } from '../../infra/queue/queue.module.js';
import { ObjectStorage } from '../../infra/storage/object-storage.js';

import { originalKey, publicVariants } from './media-keys.js';
import { MEDIA_JOBS, mediaProcessJobOptions } from './media.jobs.js';

import type { AuthenticatedUser } from '../../common/request-context/request-context.js';
import type { AppConfig } from '../../config/env.js';
import type { Media as MediaRow } from '../../generated/prisma/client.js';
import type { MediaProcessJob } from './media.jobs.js';
import type { Queue } from 'bullmq';

@Injectable()
export class MediaService {
  private readonly logger = new Logger('Media');

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: ObjectStorage,
    private readonly rateLimits: RateLimitStore,
    @InjectQueue(QUEUES.media) private readonly queue: Queue<MediaProcessJob>,
    @InjectConfig() private readonly config: AppConfig,
  ) {}

  /**
   * Reserves an upload. The same file from the same user reuses the earlier
   * one, so retries on a bad connection neither store copies nor use up the
   * daily photo limit.
   */
  async createUpload(user: AuthenticatedUser, body: UploadUrlBody): Promise<UploadUrlResponse> {
    const { kind, contentType: mime, bytes, sha256 } = body;
    let counted = false;
    // Simultaneous requests for one file meet at the unique index; the loser finds the winner's row.
    for (let attempt = 0; attempt < 3; attempt++) {
      const existing = await this.prisma.media.findFirst({
        where: { ownerId: user.id, kind, sha256, deletedAt: null, status: { not: 'rejected' } },
      });
      if (existing) {
        // Also moves updated_at, which keeps the orphan cleanup away for another 24 hours.
        const { count } = await this.prisma.media.updateMany({
          where: { id: existing.id, status: existing.status, deletedAt: null },
          data: existing.status === 'uploading' ? { mime, bytes } : { updatedAt: new Date() },
        });
        if (count === 0) continue;
        if (existing.status === 'uploading') return this.presign(existing.id, body);
        return {
          mediaId: existing.id,
          status: existing.status as 'processing' | 'ready',
          uploadUrl: null,
          headers: {},
          expiresAt: null,
        };
      }

      if (!counted) await this.countUpload(user);
      counted = true;
      const id = uuidv7();
      try {
        await this.prisma.media.create({
          data: {
            id,
            ownerId: user.id,
            kind,
            storageKeyOriginal: originalKey(id),
            mime,
            bytes,
            sha256,
          },
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          continue;
        }
        throw error;
      }
      return this.presign(id, body);
    }
    throw new AppError(ERROR_CODES.CONFLICT, 'This file is being changed, try again');
  }

  /** The client has finished its PUT. Safe to repeat. */
  async complete(user: AuthenticatedUser, mediaId: string): Promise<Media> {
    const media = await this.findOwn(user.id, mediaId);
    if (media.status === 'uploading') {
      const size = await this.storage.originalSize(media.storageKeyOriginal);
      if (size === null) {
        throw new AppError(ERROR_CODES.MEDIA_NOT_UPLOADED, 'Upload the file first');
      }
      if (size !== media.bytes) {
        throw new AppError(
          ERROR_CODES.MEDIA_SIZE_MISMATCH,
          'The uploaded file does not have the announced size',
          { details: { expectedBytes: media.bytes, actualBytes: size } },
        );
      }
      await this.prisma.media.updateMany({
        where: { id: media.id, status: 'uploading', deletedAt: null },
        data: { status: 'processing' },
      });
    }
    // Also for "processing": repeating the call repairs a job that was never queued.
    if (media.status === 'uploading' || media.status === 'processing') {
      await this.enqueue(media.id);
    }
    return this.get(user, mediaId);
  }

  async get(user: AuthenticatedUser, mediaId: string): Promise<Media> {
    return this.toMedia(await this.findOwn(user.id, mediaId));
  }

  /** CDN URLs of a media row's `variants`, for responses of other modules. */
  variantsOf(media: { variants: Prisma.JsonValue }): ImageVariants | null {
    return publicVariants(this.config.media.publicBaseUrl, media.variants);
  }

  /**
   * Call inside the transaction that attaches uploads to a listing or profile,
   * after locking the listing or user row. Returns the IDs that may be attached
   * (own, right kind, ready) and stops the cleanup from deleting them meanwhile.
   */
  async lockAttachable(
    tx: Prisma.TransactionClient,
    ownerId: string,
    kind: UploadKind,
    ids: readonly string[],
  ): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM media
      WHERE id = ANY(${ids}::uuid[]) AND owner_id = ${ownerId}::uuid
        AND kind = ${kind}::"MediaKind" AND status = 'ready' AND deleted_at IS NULL
      ORDER BY id
      FOR SHARE`;
    return new Set(rows.map((row) => row.id));
  }

  private async presign(mediaId: string, body: UploadUrlBody): Promise<UploadUrlResponse> {
    const expiresAt = new Date(Date.now() + UPLOAD_URL_TTL_SEC * 1000);
    const upload = await this.storage.presignOriginalUpload(
      originalKey(mediaId),
      body,
      UPLOAD_URL_TTL_SEC,
    );
    return {
      mediaId,
      status: 'uploading',
      uploadUrl: upload.url,
      headers: upload.headers,
      expiresAt: expiresAt.toISOString(),
    };
  }

  /** §4.4 photo uploads per day. Here and not in a guard, because reused files do not count. */
  private async countUpload(user: AuthenticatedUser): Promise<void> {
    const { bucket, windowSec, limit } = RATE_LIMIT_POLICIES.photoUpload;
    await consumeRateLimits(
      this.rateLimits,
      [
        {
          key: `rl:${bucket}:user:${user.id}:${String(windowSec)}`,
          limit: limit[user.trustTier],
          windowMs: windowSec * 1000,
        },
      ],
      { failClosed: false, buckets: [bucket], logger: this.logger },
    );
  }

  private async enqueue(mediaId: string): Promise<void> {
    try {
      await this.queue.add(MEDIA_JOBS.process, { mediaId }, mediaProcessJobOptions(mediaId));
    } catch (error) {
      // The row says "processing", so the hourly cleanup queues it again.
      this.logger.error({ err: error, mediaId }, 'Could not queue image processing');
    }
  }

  private async findOwn(ownerId: string, id: string): Promise<MediaRow> {
    const media = await this.prisma.media.findFirst({
      where: { id, ownerId, deletedAt: null, kind: { in: [...UPLOAD_KINDS] } },
    });
    if (!media) throw new AppError(ERROR_CODES.NOT_FOUND, 'Upload not found');
    return media;
  }

  private toMedia(row: MediaRow): Media {
    return {
      id: row.id,
      kind: row.kind as UploadKind,
      status: row.status,
      rejectionReason: row.rejectionReason as MediaRejectionReason | null,
      width: row.width,
      height: row.height,
      blurhash: row.blurhash,
      variants: this.variantsOf(row),
      createdAt: row.createdAt.toISOString(),
    };
  }
}
