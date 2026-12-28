import { randomBytes, randomInt } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  hammingDistance,
  hashBands,
  hashProbes,
  isMeaningfulHash,
  SAME_PHOTO_MAX_DISTANCE,
} from './image-hash.js';

function flipBits(hash: string, count: number): string {
  const bits = new Set<number>();
  while (bits.size < count) bits.add(randomInt(64));
  let value = BigInt(`0x${hash}`);
  for (const bit of bits) value ^= 1n << BigInt(bit);
  return value.toString(16).padStart(16, '0');
}

describe('image hashes', () => {
  it.each([
    ['0000000000000000', '0000000000000000', 0],
    ['0000000000000000', 'ffffffffffffffff', 64],
    ['8000000000000001', '0000000000000000', 2],
  ])('distance %s ↔ %s = %i', (a, b, bits) => {
    expect(hammingDistance(a, b)).toBe(bits);
  });

  it('finds every hash within 6 bits through the index values', () => {
    for (let i = 0; i < 2000; i++) {
      const hash = randomBytes(8).toString('hex');
      const probes = new Set(hashProbes(hash));
      const similar = flipBits(hash, randomInt(SAME_PHOTO_MAX_DISTANCE + 1));
      expect(hashBands(similar).some((band) => probes.has(band))).toBe(true);
    }
  });

  it('keeps the four pieces apart and inside a 32-bit integer', () => {
    expect(hashBands('0000000000000000')).toEqual([0, 0x10000, 0x20000, 0x30000]);
    expect(Math.max(...hashProbes('ffffffffffffffff'))).toBeLessThan(2 ** 31);
  });

  it('ignores hashes of plain areas', () => {
    expect(isMeaningfulHash('8000000000000000')).toBe(false);
    expect(isMeaningfulHash('ffffffffffffffff')).toBe(false);
    expect(isMeaningfulHash('0f0f3c3c55aa9966')).toBe(true);
  });
});
