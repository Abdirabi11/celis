import { encode as encodeBlurhash } from 'blurhash';

import type { UploadContentType, VariantName } from '@celis/contracts';

import { decodeImage, fromPixels } from './decode.js';
import { encodeWithinBudget } from './encode.js';
import { perceptualHashOf } from './phash.js';
import { CARD_BOX, fitWithin, FULL_BOX, THUMB_BOX } from './sizing.js';
import { withWatermark } from './watermark.js';

import type { DecodedImage } from './decode.js';
import type { EncodedImage, EncodeTarget } from './encode.js';

const webp: EncodeTarget['encode'] = (image, quality) =>
  image.webp({ quality, effort: 5, smartSubsample: true });

/** Byte budgets of blueprint §1.4, with KB = 1,000 bytes (the stricter reading). */
export const VARIANT_TARGETS: Record<VariantName, EncodeTarget> = {
  thumb: { box: THUMB_BOX, maxBytes: 10_000, qualities: [76, 66, 56, 46, 36], encode: webp },
  card: { box: CARD_BOX, maxBytes: 25_000, qualities: [80, 72, 64, 56, 48, 40, 32], encode: webp },
  full: { box: FULL_BOX, maxBytes: 120_000, qualities: [80, 72, 64, 56, 48, 40, 32], encode: webp },
  fullAvif: {
    box: FULL_BOX,
    maxBytes: 120_000,
    qualities: [58, 50, 42, 34, 26],
    encode: (image, quality) => image.avif({ quality, effort: 3 }),
  },
};

export interface ProcessedImage {
  mime: UploadContentType;
  /** Upright size of the original. */
  width: number;
  height: number;
  blurhash: string;
  phash: string;
  variants: Record<VariantName, EncodedImage>;
  /** Clean JPEG for the safety check: every vision API accepts it, and it has no metadata. */
  preview: Buffer;
}

/**
 * Turns an untrusted upload into its public variants. Every variant is encoded
 * again from bare pixels, so metadata (GPS!) and hidden payloads cannot survive.
 *
 * @throws ImageRejectedError when the file is not a usable image.
 */
export async function processImage(file: Buffer): Promise<ProcessedImage> {
  const { mime, original, pixels } = await decodeImage(file);
  const marked = await withWatermark(pixels);
  // One after another: a worker's memory then depends only on its concurrency setting.
  const variants = {
    thumb: await encodeWithinBudget(pixels, VARIANT_TARGETS.thumb),
    card: await encodeWithinBudget(pixels, VARIANT_TARGETS.card),
    full: await encodeWithinBudget(marked, VARIANT_TARGETS.full),
    fullAvif: await encodeWithinBudget(marked, VARIANT_TARGETS.fullAvif),
  };
  return {
    mime,
    ...original,
    blurhash: await blurhashOf(pixels),
    phash: await perceptualHashOf(pixels),
    variants,
    preview: await fromPixels(pixels).jpeg({ quality: 80 }).toBuffer(),
  };
}

async function blurhashOf(pixels: DecodedImage['pixels']): Promise<string> {
  const size = fitWithin(pixels, { width: 32, height: 32 });
  const rgba = await fromPixels(pixels)
    .resize({ ...size, fit: 'fill' })
    .ensureAlpha()
    .raw()
    .toBuffer();
  const [x, y] = size.width >= size.height ? [4, 3] : [3, 4];
  return encodeBlurhash(new Uint8ClampedArray(rgba), size.width, size.height, x, y);
}
