import { fromPixels } from './decode.js';

import type { DecodedImage } from './decode.js';

const SAMPLE = 32;
const LOW = 8;

/** DCT-II basis: COS[u][x] for the 8 lowest frequencies. */
const COS = Array.from({ length: LOW }, (_, u) =>
  Array.from({ length: SAMPLE }, (_, x) => Math.cos(((2 * x + 1) * u * Math.PI) / (2 * SAMPLE))),
);

/**
 * 64-bit DCT perceptual hash (16 hex digits) of 32×32 grey values. Similar
 * pictures differ in few bits, whatever their size, format or compression.
 */
export function perceptualHash(grey: Uint8Array): string {
  if (grey.length !== SAMPLE * SAMPLE) throw new Error('perceptualHash needs 32×32 grey values');
  const coefficients: number[] = [];
  for (const cosY of COS) {
    for (const cosX of COS) {
      let sum = 0;
      for (const [y, cy] of cosY.entries()) {
        for (const [x, cx] of cosX.entries()) sum += (grey[y * SAMPLE + x] ?? 0) * cx * cy;
      }
      // Rounding hides floating-point noise, so a flat image always hashes the same.
      coefficients.push(Math.round(sum * 1000) / 1000);
    }
  }
  // The first coefficient is the average brightness; it would distort the median.
  const sorted = coefficients.slice(1).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  let hash = 0n;
  for (const value of coefficients) hash = (hash << 1n) | (value > median ? 1n : 0n);
  return hash.toString(16).padStart(16, '0');
}

export async function perceptualHashOf(pixels: DecodedImage['pixels']): Promise<string> {
  const grey = await fromPixels(pixels)
    .resize(SAMPLE, SAMPLE, { fit: 'fill' })
    .greyscale()
    .raw()
    .toBuffer();
  return perceptualHash(grey);
}
