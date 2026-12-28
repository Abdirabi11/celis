import { createHash } from 'node:crypto';

/**
 * Title words without case, accents, punctuation, order or repetition, so
 * "iPhone 13, 128GB!" and "128gb IPHONE 13" are the same listing.
 */
export function normalizeTitle(title: string): string {
  const words = title
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== '');
  return [...new Set(words)].sort().join(' ');
}

/** Steps of 20%: a slightly different price does not make a different listing. */
export function priceBucket(priceMinor: bigint): number {
  return priceMinor <= 0n ? -1 : Math.floor(Math.log(Number(priceMinor)) / Math.log(1.2));
}

/** `listings.content_hash` (blueprint §4.3). */
export function contentHash(listing: {
  title: string;
  categoryId: string;
  priceMinor: bigint;
}): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        normalizeTitle(listing.title),
        listing.categoryId,
        priceBucket(listing.priceMinor),
      ]),
    )
    .digest('hex');
}
