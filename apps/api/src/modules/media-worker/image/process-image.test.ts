import { randomBytes } from 'node:crypto';

import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import type { MediaRejectionReason } from '@celis/contracts';

import { detectImageFormat } from './detect-format.js';
import { ImageRejectedError } from './image-rejected.error.js';
import { processImage, VARIANT_TARGETS } from './process-image.js';

const flat = (width: number, height: number, background = '#336699') =>
  sharp({ create: { width, height, channels: 3, background } });

async function rejection(file: Buffer): Promise<MediaRejectionReason> {
  const error: unknown = await processImage(file).catch((e: unknown) => e);
  if (!(error instanceof ImageRejectedError)) throw new Error('expected a rejection');
  return error.reason;
}

describe('detectImageFormat', () => {
  it('recognises the accepted formats by content', async () => {
    const image = flat(8, 8);
    expect(detectImageFormat(await image.clone().jpeg().toBuffer())).toBe('image/jpeg');
    expect(detectImageFormat(await image.clone().png().toBuffer())).toBe('image/png');
    expect(detectImageFormat(await image.clone().webp().toBuffer())).toBe('image/webp');
    expect(detectImageFormat(Buffer.from('\0\0\0\x18ftypheic\0\0\0\0', 'latin1'))).toBe(
      'image/heic',
    );
  });

  it('refuses everything else', async () => {
    const image = flat(8, 8);
    expect(detectImageFormat(await image.clone().gif().toBuffer())).toBeNull();
    expect(detectImageFormat(await image.clone().avif().toBuffer())).toBeNull();
    expect(detectImageFormat(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(detectImageFormat(Buffer.from([0xff, 0xd8, 0xff]))).toBeNull();
    expect(detectImageFormat(Buffer.alloc(0))).toBeNull();
  });
});

describe('processImage', () => {
  it('keeps every budget even for pure noise, the worst case', async () => {
    const noise = sharp(randomBytes(1200 * 1600 * 3), {
      raw: { width: 1200, height: 1600, channels: 3 },
    });
    const { variants } = await processImage(await noise.jpeg({ quality: 90 }).toBuffer());
    for (const [name, target] of Object.entries(VARIANT_TARGETS)) {
      const variant = variants[name as keyof typeof variants];
      expect(variant.body.length, name).toBeLessThanOrEqual(target.maxBytes);
      expect(variant.w / variant.h, name).toBeCloseTo(0.75, 1);
    }
  }, 60_000);

  it('marks the bottom right corner of full, and nothing else', async () => {
    const { variants } = await processImage(await flat(1200, 900).png().toBuffer());
    const spread = async (body: Buffer, corner: 'left' | 'right') => {
      const { width, height } = await sharp(body).metadata();
      const [w, h] = [Math.floor(width / 4), Math.floor(height / 6)];
      const region = {
        left: corner === 'left' ? 0 : width - w,
        top: height - h,
        width: w,
        height: h,
      };
      const cut = await sharp(body).extract(region).png().toBuffer();
      return Math.max(...(await sharp(cut).stats()).channels.map((c) => c.stdev));
    };
    expect(await spread(variants.full.body, 'right')).toBeGreaterThan(5);
    expect(await spread(variants.fullAvif.body, 'right')).toBeGreaterThan(5);
    expect(await spread(variants.full.body, 'left')).toBeLessThan(1);
    expect(await spread(variants.card.body, 'right')).toBeLessThan(1);
  });

  it('works for 1×1 and extreme panoramas', async () => {
    const dot = await processImage(await flat(1, 1).png().toBuffer());
    expect(dot).toMatchObject({ width: 1, height: 1 });
    const strip = await processImage(await flat(5000, 3).png().toBuffer());
    expect(strip.variants.full).toMatchObject({ w: 1080, h: 1 });
  });

  it('accepts greyscale and CMYK files', async () => {
    const grey = await flat(300, 200).greyscale().toColourspace('b-w').png().toBuffer();
    expect((await processImage(grey)).width).toBe(300);
    const cmyk = await flat(300, 200).toColourspace('cmyk').jpeg().toBuffer();
    expect((await processImage(cmyk)).width).toBe(300);
  });

  it('rejects non-images, damaged images and pixel bombs', async () => {
    expect(await rejection(Buffer.from('hello, I am a photo'))).toBe('not_an_image');
    const jpeg = await flat(800, 600).jpeg().toBuffer();
    expect(await rejection(jpeg.subarray(0, jpeg.length / 2))).toBe('unreadable');
    const header = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), randomBytes(500)]);
    expect(await rejection(header)).toBe('unreadable');
    const bomb = await flat(9000, 9000).png({ compressionLevel: 9 }).toBuffer();
    expect(bomb.length).toBeLessThan(1_000_000);
    expect(await rejection(bomb)).toBe('too_many_pixels');
  }, 30_000);
});
