import { fromPixels } from './decode.js';
import { fitWithin } from './sizing.js';

import type { DecodedImage } from './decode.js';
import type { Size } from './sizing.js';
import type { Sharp } from 'sharp';

export interface EncodedImage {
  body: Buffer;
  w: number;
  h: number;
  quality: number;
}

export interface EncodeTarget {
  box: Size;
  maxBytes: number;
  /** Highest first. The highest one that fits is used. */
  qualities: readonly [number, ...number[]];
  encode: (image: Sharp, quality: number) => Sharp;
}

/**
 * Encodes at the best quality that fits the byte budget (blueprint §1.4). If
 * even the lowest quality is too big (dense foliage, noise), the picture is
 * made smaller, so the budget always holds. Needs few encodes even in the
 * worst case, so a hostile image cannot occupy a worker for long.
 */
export async function encodeWithinBudget(
  pixels: DecodedImage['pixels'],
  target: EncodeTarget,
): Promise<EncodedImage> {
  let size = fitWithin(pixels, target.box);
  for (;;) {
    // Resized once per size, not once per quality.
    const data = await fromPixels(pixels)
      .resize({ ...size, fit: 'fill' })
      .raw()
      .toBuffer();
    const at = async (quality: number): Promise<EncodedImage> => {
      const body = await target.encode(fromPixels({ data, ...size }), quality).toBuffer();
      return { body, w: size.width, h: size.height, quality };
    };
    const fits = (image: EncodedImage) => image.body.length <= target.maxBytes;

    // Most photos fit at the highest quality.
    const [highest, ...lower] = target.qualities;
    const best = await at(highest);
    if (fits(best)) return best;

    const smallest = await at(lower.at(-1) ?? highest);
    if (fits(smallest)) {
      // Binary search between the two: `found` always fits, everything before `low` does not.
      let found = smallest;
      let low = 0;
      let high = lower.length - 1;
      while (low < high) {
        const middle = Math.floor((low + high) / 2);
        const candidate = await at(lower[middle] ?? highest);
        if (fits(candidate)) {
          found = candidate;
          high = middle;
        } else {
          low = middle + 1;
        }
      }
      return found;
    }

    if (size.width <= 16 && size.height <= 16) {
      throw new Error(`Cannot encode within ${String(target.maxBytes)} bytes`);
    }
    // Bytes grow with the area. At least 10% smaller each round, so this ends.
    const scale = Math.min(0.9, Math.sqrt(target.maxBytes / smallest.body.length));
    size = {
      width: Math.max(1, Math.round(size.width * scale)),
      height: Math.max(1, Math.round(size.height * scale)),
    };
  }
}
