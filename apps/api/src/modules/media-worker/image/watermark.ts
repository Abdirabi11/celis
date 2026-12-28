import { fromPixels } from './decode.js';

import type { DecodedImage } from './decode.js';

/** On smaller pictures a readable mark would cover the product. */
const MIN_SHORT_SIDE = 160;

/**
 * "Celis" drawn as strokes, not text: servers have no predictable fonts.
 * A dark edge keeps it visible on white, the light fill on black.
 */
const LETTERS = [
  'M44.1 17.9 A20 20 0 1 0 44.1 46.1', // C
  'M58 38 H86 A14 14 0 1 0 81 48.7', // e
  'M102 12 V52', // l
  'M118 26 V52 M118 13 V13.1', // i
  'M150 29.5 C147 24 133 23.5 133 31.5 C133 39 151.5 36.5 151.5 44.5 C151.5 53.5 136 53.5 132.5 46.5', // s
].join(' ');

function markSvg(width: number): Buffer {
  const height = Math.round((width * 64) / 164);
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="${String(height)}" viewBox="0 0 164 64" fill="none" stroke-linecap="round" stroke-linejoin="round">` +
      `<path d="${LETTERS}" stroke="#000" stroke-opacity="0.28" stroke-width="10"/>` +
      `<path d="${LETTERS}" stroke="#fff" stroke-opacity="0.62" stroke-width="6"/></svg>`,
  );
}

/** Adds the mark to the bottom right corner, the same place in every language. */
export async function withWatermark(
  pixels: DecodedImage['pixels'],
): Promise<DecodedImage['pixels']> {
  const { width, height } = pixels;
  const shortSide = Math.min(width, height);
  if (shortSide < MIN_SHORT_SIDE) return pixels;
  const markWidth = Math.round(shortSide * 0.16);
  const margin = Math.round(markWidth * 0.18);
  const markHeight = Math.round((markWidth * 64) / 164);
  const data = await fromPixels(pixels)
    .composite([
      {
        input: markSvg(markWidth),
        left: width - markWidth - margin,
        top: height - markHeight - margin,
      },
    ])
    .removeAlpha()
    .raw()
    .toBuffer();
  return { data, width, height };
}
