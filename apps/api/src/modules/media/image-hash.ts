/** Two photos this close (of 64 bits) count as the same picture (blueprint §4.3). */
export const SAME_PHOTO_MAX_DISTANCE = 6;

const BANDS = 4;
const BAND_BITS = 16;

/** Number of differing bits between two 16-digit hex hashes, 0–64. */
export function hammingDistance(a: string, b: string): number {
  let difference = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let bits = 0;
  for (; difference > 0n; difference >>= 1n) bits += Number(difference & 1n);
  return bits;
}

/**
 * Plain areas of one colour give nearly empty (or full) hashes that all look
 * alike. They say nothing about the picture, so they are not compared.
 */
export function isMeaningfulHash(hash: string): boolean {
  const bits = hammingDistance(hash, '0');
  return bits >= 8 && bits <= 56;
}

/** The four 16-bit pieces of a hash, each marked with its position. Stored in listings.image_phash_bands. */
export function hashBands(hash: string): number[] {
  return Array.from({ length: BANDS }, (_, band) => {
    const piece = Number.parseInt(hash.slice(band * 4, band * 4 + 4), 16);
    return (band << BAND_BITS) | piece;
  });
}

/**
 * Pieces to search for. Six differing bits spread over four pieces leave at
 * least one piece with no more than one, so every similar photo shares one of
 * these values. The database index finds them; hammingDistance confirms.
 */
export function hashProbes(hash: string): number[] {
  return hashBands(hash).flatMap((band) => [
    band,
    ...Array.from({ length: BAND_BITS }, (_, bit) => band ^ (1 << bit)),
  ]);
}
