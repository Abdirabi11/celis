import decodeHeic from 'heic-decode';
import sharp from 'sharp';

import type { UploadContentType } from '@celis/contracts';

import { detectImageFormat } from './detect-format.js';
import { ImageRejectedError } from './image-rejected.error.js';
import { FULL_BOX, fitWithin } from './sizing.js';

import type { Sharp } from 'sharp';

/** Guards against small files that unpack to gigabytes. Covers 50 MP phone cameras. */
export const MAX_PIXELS = 64_000_000;

/** Upright sRGB pixels at `full` size, with nothing left of the original file but the picture. */
export interface DecodedImage {
  mime: UploadContentType;
  /** Upright size of the original. */
  original: { width: number; height: number };
  pixels: { data: Buffer; width: number; height: number };
}

export const RGB = 3;

/** Opens `pixels` in Sharp. */
export function fromPixels({ data, width, height }: DecodedImage['pixels']): Sharp {
  return sharp(data, { raw: { width, height, channels: RGB } });
}

/** @throws ImageRejectedError when the file is not a usable image. */
export async function decodeImage(file: Buffer): Promise<DecodedImage> {
  const mime = detectImageFormat(file);
  if (!mime) throw new ImageRejectedError('not_an_image');
  try {
    // Only the header is read here, so oversized images cost nothing.
    const header = await sharp(file, { limitInputPixels: false }).metadata();
    if (header.width * header.height > MAX_PIXELS) throw new ImageRejectedError('too_many_pixels');

    const upright = mime === 'image/heic' ? await openHeic(file) : openWithSharp(file);
    // EXIF orientations 5–8 are the ones turned by 90°. HEIC is already upright here.
    const { width, height } = mime === 'image/heic' ? await upright.metadata() : header.autoOrient;
    const target = fitWithin({ width, height }, FULL_BOX);
    const { data, info } = await upright
      .resize({ ...target, fit: 'fill' })
      .flatten({ background: '#ffffff' })
      .toColourspace('srgb')
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    if (info.channels !== RGB) throw new Error(`Expected RGB, got ${String(info.channels)}`);
    return {
      mime,
      original: { width, height },
      pixels: { data, width: info.width, height: info.height },
    };
  } catch (error) {
    if (error instanceof ImageRejectedError) throw error;
    // Decoding is pure computation on this file: a failure means the file is damaged.
    throw new ImageRejectedError('unreadable', { cause: error });
  }
}

function openWithSharp(file: Buffer): Sharp {
  // First frame only; tolerate harmless warnings, but not missing data.
  return sharp(file, { limitInputPixels: MAX_PIXELS, failOn: 'error', pages: 1 }).autoOrient();
}

/** Sharp's prebuilt binaries cannot decode HEVC (patents), which is what iPhones put in HEIC. */
async function openHeic(file: Buffer): Promise<Sharp> {
  const { data, width, height } = await decodeHeic({ buffer: file });
  if (width * height > MAX_PIXELS) throw new ImageRejectedError('too_many_pixels');
  return sharp(Buffer.from(data.buffer, data.byteOffset, data.byteLength), {
    raw: { width, height, channels: 4 },
  });
}
