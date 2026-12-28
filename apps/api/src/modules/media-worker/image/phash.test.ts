import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { hammingDistance } from '../../media/index.js';

import { decodeImage } from './decode.js';
import { perceptualHash, perceptualHashOf } from './phash.js';

const svg = (body: string) =>
  sharp(
    Buffer.from(
      `<svg width="640" height="480"><rect width="640" height="480" fill="#ddd"/>${body}</svg>`,
    ),
  );
const phone = () =>
  svg(
    '<rect x="220" y="40" width="200" height="400" rx="30" fill="#222"/><circle cx="260" cy="90" r="20" fill="#fff"/>',
  );
const sofa = () =>
  svg(
    '<rect x="40" y="260" width="560" height="140" fill="#a33"/><rect x="90" y="160" width="460" height="110" fill="#822"/>',
  );

const hash = async (file: Buffer) => perceptualHashOf((await decodeImage(file)).pixels);

describe('perceptualHash', () => {
  it('is 64 bits as 16 hex digits and the same every time', async () => {
    const file = await phone().png().toBuffer();
    expect(await hash(file)).toMatch(/^[0-9a-f]{16}$/);
    expect(await hash(file)).toBe(await hash(file));
  });

  it('barely changes when a photo is resized and compressed again', async () => {
    const original = await hash(await phone().png().toBuffer());
    const copy = await hash(await phone().resize(320).jpeg({ quality: 40 }).toBuffer());
    expect(hammingDistance(original, copy)).toBeLessThanOrEqual(6);
  });

  it('differs clearly for another picture', async () => {
    const [a, b] = [await phone().png().toBuffer(), await sofa().png().toBuffer()];
    expect(hammingDistance(await hash(a), await hash(b))).toBeGreaterThan(16);
  });

  it('handles a flat image and refuses the wrong input size', () => {
    expect(perceptualHash(new Uint8Array(1024).fill(120))).toBe('8000000000000000');
    expect(() => perceptualHash(new Uint8Array(10))).toThrow('32×32');
  });
});
