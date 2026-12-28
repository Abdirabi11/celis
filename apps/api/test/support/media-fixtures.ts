// Sample uploads. Generated, so no real photo (or 4 MB file) sits in the repository;
// only the HEIC is a file, because nothing in our stack can write HEVC.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import sharp from 'sharp';

/** Small deterministic random generator (mulberry32), so every run sees the same picture. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Clouds of detail at every scale, like a real scene, plus fine sensor noise. */
async function scene(width: number, height: number, grain: number): Promise<Buffer> {
  const next = random(7);
  let size = { width: 8, height: 6 };
  let pixels = Buffer.from(Array.from({ length: 8 * 6 * 3 }, () => 40 + next() * 175));
  for (let amplitude = 90; size.width < width; amplitude *= 0.62) {
    const from = size;
    size = {
      width: Math.min(width, from.width * 2),
      height: Math.min(height, from.height * 2),
    };
    pixels = await sharp(pixels, { raw: { ...from, channels: 3 } })
      .resize({ ...size, fit: 'fill' })
      .raw()
      .toBuffer();
    const last = size.width === width;
    const strength = last ? grain : amplitude;
    for (let i = 0; i < pixels.length; i++) {
      const value = (pixels[i] ?? 0) + (next() - 0.5) * strength;
      pixels[i] = Math.max(0, Math.min(255, value));
    }
  }
  return pixels;
}

const GPS_EXIF = {
  IFD0: { Make: 'TestPhone', Model: 'Celis One' },
  IFD3: {
    GPSLatitudeRef: 'N',
    GPSLatitude: '2/1 2/1 4500/100',
    GPSLongitudeRef: 'E',
    GPSLongitude: '45/1 20/1 1200/100',
  },
};

/** 12 MP JPEG of about 4 MB with GPS coordinates. */
export async function largePhotoWithGps(): Promise<Buffer> {
  const [width, height] = [4000, 3000];
  return sharp(await scene(width, height, 34), { raw: { width, height, channels: 3 } })
    .withExif(GPS_EXIF)
    .jpeg({ quality: 91 })
    .toBuffer();
}

/** Stored lying on its side with EXIF orientation 6. Upright it is 900×1200, red on top, blue below. */
export async function rotatedPortrait(): Promise<Buffer> {
  const upright = await sharp({
    create: { width: 900, height: 1200, channels: 3, background: '#d02020' },
  })
    .composite([
      {
        input: { create: { width: 900, height: 600, channels: 3, background: '#2020d0' } },
        left: 0,
        top: 600,
      },
    ])
    .png()
    .toBuffer();
  return sharp(upright)
    .rotate(-90)
    .withExif(GPS_EXIF)
    .withMetadata({ orientation: 6 })
    .jpeg()
    .toBuffer();
}

/** PNG with transparency. */
export function transparentPng(): Promise<Buffer> {
  return sharp({
    create: { width: 800, height: 600, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([
      {
        input: Buffer.from(
          '<svg width="400" height="400"><circle cx="200" cy="200" r="180" fill="#0a7"/></svg>',
        ),
      },
    ])
    .png()
    .toBuffer();
}

export function tinyImage(): Promise<Buffer> {
  return sharp({ create: { width: 48, height: 36, channels: 3, background: '#c84' } })
    .webp()
    .toBuffer();
}

/** HEVC-coded HEIC (as iPhones write), 1200×900, with GPS EXIF. Made with macOS `sips`. */
export function heicPhoto(): Buffer {
  return readFileSync(join(import.meta.dirname, '..', 'fixtures', 'photo-gps.heic'));
}

/** What someone gets by renaming page.html to photo.jpg. */
export function fakeJpeg(): Buffer {
  return Buffer.from('<!doctype html><script>alert(1)</script>'.repeat(20));
}

/** Whether a file's EXIF block has a GPS directory (tag 0x8825). */
export async function hasGps(file: Buffer): Promise<boolean> {
  const { exif } = await sharp(file).metadata();
  return exif !== undefined && /8825|2588/.test(exif.toString('hex'));
}
