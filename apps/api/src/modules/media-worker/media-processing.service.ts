import { createHash } from 'node:crypto';

import { Injectable, Logger } from '@nestjs/common';

import { MAX_UPLOAD_BYTES, VARIANT_NAMES } from '@celis/contracts';
import type { MediaRejectionReason } from '@celis/contracts';

import { InjectConfig } from '../../config/config.module.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { ObjectStorage } from '../../infra/storage/object-storage.js';
import { variantKey, variantPrefix } from '../media/index.js';

import { ImageRejectedError } from './image/image-rejected.error.js';
import { processImage } from './image/process-image.js';
import { ImageSafetyProvider } from './safety/image-safety.provider.js';

import type { AppConfig } from '../../config/env.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { StoredVariants } from '../media/index.js';
import type { ProcessedImage } from './image/process-image.js';
import type { ImageSafetyResult } from './safety/image-safety.provider.js';

/** `media.process` (blueprint §3.4 steps 5–8). Running it twice is harmless. */
@Injectable()
export class MediaProcessingService {
  private readonly logger = new Logger('MediaProcessing');

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: ObjectStorage,
    private readonly safety: ImageSafetyProvider,
    @InjectConfig() private readonly config: AppConfig,
  ) {
    if (safety.name === 'noop') {
      this.logger.warn('Image safety check is off (IMAGE_SAFETY_PROVIDER=noop)');
    }
  }

  async process(mediaId: string): Promise<void> {
    const startedAt = Date.now();
    const media = await this.prisma.media.findFirst({
      where: { id: mediaId, status: 'processing', deletedAt: null },
    });
    if (!media) return;

    const file = await this.storage.readOriginal(media.storageKeyOriginal, MAX_UPLOAD_BYTES);
    if (!file) throw new Error(`Original of media ${mediaId} is missing or too large`);

    let image: ProcessedImage;
    try {
      // The upload URL stays valid for a few minutes after "complete": make sure this is the announced file.
      const sha256 = createHash('sha256').update(file).digest('hex');
      if (media.sha256 !== null && sha256 !== media.sha256) {
        throw new ImageRejectedError('checksum_mismatch');
      }
      image = await processImage(file);
    } catch (error) {
      if (!(error instanceof ImageRejectedError)) throw error;
      this.logger.log({ mediaId, reason: error.reason, cause: error.cause }, 'Upload rejected');
      await this.reject(mediaId, error.reason);
      return;
    }

    const verdict = await this.safety.classify(image.preview);
    const facts = {
      width: image.width,
      height: image.height,
      bytes: file.length,
      mime: image.mime,
      phash: image.phash,
      nsfwScore: verdict.score,
      moderationLabels: verdict.labels,
    } satisfies Prisma.MediaUpdateManyMutationInput;
    if (verdict.score !== null && verdict.score >= this.config.media.safety.threshold) {
      this.logger.warn({ mediaId, score: verdict.score }, 'Upload refused by the safety check');
      await this.reject(mediaId, 'unsafe', { facts, verdict });
      return;
    }

    const variants = await this.publish(mediaId, image);
    const { count } = await this.prisma.media.updateMany({
      where: { id: mediaId, status: 'processing', deletedAt: null },
      data: { ...facts, blurhash: image.blurhash, variants, status: 'ready' },
    });
    if (count === 0) {
      // Finished by a parallel run (its files are the same ones: keep them) or deleted meanwhile.
      const now = await this.prisma.media.findUnique({ where: { id: mediaId } });
      if (!now || now.deletedAt) await this.storage.deletePublicPrefix(variantPrefix(mediaId));
      return;
    }
    const sizes = Object.fromEntries(VARIANT_NAMES.map((name) => [name, variants[name].bytes]));
    this.logger.log({ mediaId, ms: Date.now() - startedAt, original: file.length, sizes }, 'Ready');
  }

  private async publish(mediaId: string, image: ProcessedImage): Promise<StoredVariants> {
    const stored = await Promise.all(
      VARIANT_NAMES.map(async (name) => {
        const { body, w, h } = image.variants[name];
        const key = variantKey(mediaId, name, body);
        await this.storage.putPublic(key, body, name === 'fullAvif' ? 'image/avif' : 'image/webp');
        return [name, { key, w, h, bytes: body.length }] as const;
      }),
    );
    return Object.fromEntries(stored) as unknown as StoredVariants;
  }

  private async reject(
    mediaId: string,
    reason: MediaRejectionReason,
    unsafe?: { facts: Prisma.MediaUpdateManyMutationInput; verdict: ImageSafetyResult },
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.media.updateMany({
        where: { id: mediaId, status: 'processing', deletedAt: null },
        data: { ...unsafe?.facts, status: 'rejected', rejectionReason: reason },
      });
      // Only the run that changed the status opens the case, so there is never a second one.
      if (count === 0 || !unsafe) return;
      await tx.moderationCase.create({
        data: {
          targetType: 'media',
          targetId: mediaId,
          source: 'auto',
          // 80–100 for scores from 0.8 up: ahead of routine reviews.
          priority: Math.round((unsafe.verdict.score ?? 0) * 100),
        },
      });
    });
  }
}
