import { createHash } from 'node:crypto';

import { z } from 'zod';

import { VARIANT_NAMES } from '@celis/contracts';
import type { ImageVariants, VariantName } from '@celis/contracts';

const StoredVariantSchema = z.object({
  key: z.string(),
  w: z.number(),
  h: z.number(),
  bytes: z.number(),
});
/** The `media.variants` column. */
export const StoredVariantsSchema = z.object({
  thumb: StoredVariantSchema,
  card: StoredVariantSchema,
  full: StoredVariantSchema,
  fullAvif: StoredVariantSchema,
});
export type StoredVariants = z.infer<typeof StoredVariantsSchema>;

export function originalKey(mediaId: string): string {
  return `uploads/${mediaId}`;
}

/** Every variant of one image lives under this prefix. */
export function variantPrefix(mediaId: string): string {
  return `media/${mediaId}/`;
}

/** e.g. `media/<id>/card-3f2a9c1b7d04.webp`. The hash makes the key safe to cache forever. */
export function variantKey(mediaId: string, name: VariantName, content: Buffer): string {
  const hash = createHash('sha256').update(content).digest('hex').slice(0, 12);
  const [file, extension] = name === 'fullAvif' ? ['full', 'avif'] : [name, 'webp'];
  return `${variantPrefix(mediaId)}${file}-${hash}.${extension}`;
}

/** Adds CDN URLs to the stored variants. null when there are none (or they are malformed). */
export function publicVariants(baseUrl: string, stored: unknown): ImageVariants | null {
  const parsed = StoredVariantsSchema.safeParse(stored);
  if (!parsed.success) return null;
  return Object.fromEntries(
    VARIANT_NAMES.map((name) => {
      const { key, ...size } = parsed.data[name];
      return [name, { url: `${baseUrl}/${key}`, ...size }];
    }),
  ) as unknown as ImageVariants;
}
