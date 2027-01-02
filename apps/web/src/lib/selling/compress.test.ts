import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { UnreadablePhotoError } from '@celis/selling/errors';
import { PHOTO_MAX_BYTES, targetSize } from '@celis/selling/photos';

import { phonePhoto } from '@/test/photo';

import { compressPhoto } from './compress';

/** Browsers draw and encode; here sharp does. The real thing is measured in e2e/selling.spec.ts. */
const written: { type: string; quality: number; width: number }[] = [];
let canWriteWebp = true;
let bytesPerPixel: number | null = null;
const closed = vi.fn();

class FakeCanvas {
  private pixels: Buffer | null = null;
  constructor(
    readonly width: number,
    readonly height: number,
  ) {}
  getContext() {
    return {
      fillRect: () => undefined,
      drawImage: (bitmap: { data: Buffer }) => (this.pixels = bitmap.data),
    };
  }
  async convertToBlob({ type, quality }: { type: string; quality: number }): Promise<Blob> {
    const { width, height } = this;
    written.push({ type, quality, width });
    if (type === 'image/webp' && !canWriteWebp) return new Blob(['png'], { type: 'image/png' });
    if (bytesPerPixel !== null) {
      const size = Math.round(width * height * bytesPerPixel * quality);
      return new Blob([new Uint8Array(size)], { type });
    }
    if (!this.pixels) throw new Error('Nothing was drawn');
    const picture = sharp(this.pixels).resize(width, height, { fit: 'fill' });
    const options = { quality: Math.round(quality * 100) };
    const bytes = await (
      type === 'image/webp' ? picture.webp(options) : picture.jpeg(options)
    ).toBuffer();
    return new Blob([new Uint8Array(bytes)], { type });
  }
}

beforeEach(() => {
  written.length = 0;
  canWriteWebp = true;
  bytesPerPixel = null;
  closed.mockReset();
  vi.stubGlobal('OffscreenCanvas', FakeCanvas);
  vi.stubGlobal('createImageBitmap', async (file: Blob, options: object) => {
    expect(options).toEqual({ imageOrientation: 'from-image' });
    const { data, info } = await sharp(Buffer.from(await file.arrayBuffer()))
      .rotate()
      .png({ compressionLevel: 0 })
      .toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height, close: closed };
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const fileOf = (bytes: Buffer) => new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' });
const metadataOf = async (blob: Blob) => sharp(Buffer.from(await blob.arrayBuffer())).metadata();
const small = (seed = 1) => phonePhoto(seed, { width: 400, height: 300, detail: 40 });

describe('targetSize', () => {
  it.each([
    [4000, 3000, 1600, 1200],
    [3000, 4000, 1200, 1600],
    [1600, 900, 1600, 900],
    [640, 480, 640, 480],
    [20_000, 3, 1600, 1],
  ])('%i×%i → %i×%i', (width, height, toWidth, toHeight) => {
    expect(targetSize(width, height)).toEqual({ width: toWidth, height: toHeight });
  });
});

describe('compressPhoto', () => {
  it('makes a photo of 4 MB smaller than 400 KB, 1600 px, without EXIF', async () => {
    const original = await phonePhoto(1);
    expect(original.length).toBeGreaterThan(3_500_000);
    expect((await sharp(original).metadata()).exif).toBeDefined();

    const { blob, sha256 } = await compressPhoto(fileOf(original));
    expect(blob.size).toBeLessThanOrEqual(PHOTO_MAX_BYTES);
    expect(blob.type).toBe('image/webp');
    const metadata = await metadataOf(blob);
    expect(metadata).toMatchObject({ width: 1600, height: 1200 });
    expect(metadata.exif).toBeUndefined();
    const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
    expect(sha256).toBe(Buffer.from(hash).toString('hex'));
    expect(closed).toHaveBeenCalledOnce();
  });

  it('turns photos upright, since the EXIF that says how is gone', async () => {
    const lying = await sharp(await small())
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    const { blob } = await compressPhoto(fileOf(lying));
    expect(await metadataOf(blob)).toMatchObject({ width: 300, height: 400 });
  });

  it('writes JPEG where the browser cannot write WebP', async () => {
    canWriteWebp = false;
    const { blob } = await compressPhoto(fileOf(await small()));
    expect(blob.type).toBe('image/jpeg');
    expect((await metadataOf(blob)).format).toBe('jpeg');
    expect(written.map(({ type }) => type)).toEqual(['image/webp', 'image/jpeg']);
  });

  it('lowers the quality first, then the size, until it fits', async () => {
    const file = fileOf(await phonePhoto(1, { width: 2000, height: 1500, detail: 40 }));
    // 1600 × 1200 at quality 0.75: 403 KB.
    bytesPerPixel = 0.28;
    expect((await compressPhoto(file)).blob.size).toBeLessThanOrEqual(PHOTO_MAX_BYTES);
    expect(written.map(({ quality }) => quality)).toEqual([0.75, 0.65]);

    written.length = 0;
    bytesPerPixel = 0.6;
    expect((await compressPhoto(file)).blob.size).toBeLessThanOrEqual(PHOTO_MAX_BYTES);
    expect(written.map(({ width }) => width)).toEqual([
      ...[1600, 1600, 1600, 1600],
      ...[1280, 1280, 1280, 1280],
    ]);
  });

  it('says when a file is not a photo', async () => {
    await expect(compressPhoto(new Blob(['%PDF-1.7']))).rejects.toThrow(UnreadablePhotoError);
  });
});
