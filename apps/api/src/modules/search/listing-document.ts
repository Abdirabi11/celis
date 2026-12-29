import type { TrustTier } from '@celis/contracts';

import { publicVariants } from '../media/index.js';
import { getTier } from '../trust/index.js';

import type { ListingCondition, ListingStatus, Prisma } from '../../generated/prisma/client.js';
import type { Catalog } from './search-catalog.js';

/** Enough to match on; the full text is on the listing page. */
const DESCRIPTION_LENGTH = 500;
/** For listings without an expiry date. The year 9999, in milliseconds. */
const NEVER = 253_402_300_799_000;

/** One listing in Meilisearch. Dates are milliseconds, so they can be compared. */
export interface ListingDocument {
  id: string;
  status: ListingStatus;
  title: string;
  description: string;
  /** Root first, the listing's own category last. */
  category_ids: string[];
  category_names: string[];
  price_minor: number;
  currency: string;
  condition: ListingCondition;
  city_id: string;
  district_id: string | null;
  /** To hide the listings of a seller who blocked the visitor. */
  seller_id: string;
  seller_trust_tier: TrustTier;
  published_at: number;
  bumped_at: number | null;
  /** Position in "newest": the last bump, else the publication. */
  rank_at: number;
  /** Hides a listing from the moment it expires, before the hourly job runs. */
  expires_at: number;
  image: string | null;
  blurhash: string | null;
  /** Filterable category attributes, e.g. attr_brand. */
  [attribute: `attr_${string}`]: unknown;
}

export const DOCUMENT_SELECT = {
  id: true,
  status: true,
  title: true,
  description: true,
  sellerId: true,
  categoryId: true,
  priceMinor: true,
  currency: true,
  condition: true,
  cityId: true,
  districtId: true,
  attributes: true,
  publishedAt: true,
  bumpedAt: true,
  expiresAt: true,
  createdAt: true,
  seller: { select: { status: true, role: true, trustScore: true, createdAt: true } },
  media: {
    orderBy: { position: 'asc' },
    take: 1,
    select: { media: { select: { variants: true, blurhash: true } } },
  },
} as const satisfies Prisma.ListingSelect;

export type DocumentRow = Prisma.ListingGetPayload<{ select: typeof DOCUMENT_SELECT }>;

/** Only what everybody may open belongs in the index. */
export function isSearchable(
  row: Pick<DocumentRow, 'status' | 'expiresAt' | 'seller'>,
  now: Date,
): boolean {
  return (
    row.status === 'active' &&
    (row.expiresAt === null || row.expiresAt > now) &&
    (row.seller.status === 'active' || row.seller.status === 'limited')
  );
}

export function toListingDocument(
  row: DocumentRow,
  catalog: Catalog,
  mediaBaseUrl: string,
  now: Date,
): ListingDocument {
  const category = catalog.categories.get(row.categoryId);
  if (!category) throw new Error(`Category ${row.categoryId} does not exist`);
  const publishedAt = row.publishedAt ?? row.createdAt;
  const cover = row.media[0]?.media;
  const values = row.attributes as Record<string, unknown>;
  return {
    id: row.id,
    status: row.status,
    title: row.title,
    description: Array.from(row.description).slice(0, DESCRIPTION_LENGTH).join(''),
    category_ids: category.path,
    category_names: category.names,
    price_minor: Number(row.priceMinor),
    currency: row.currency,
    condition: row.condition,
    city_id: row.cityId,
    district_id: row.districtId,
    seller_id: row.sellerId,
    seller_trust_tier: getTier(row.seller, now),
    published_at: publishedAt.getTime(),
    bumped_at: row.bumpedAt?.getTime() ?? null,
    rank_at: (row.bumpedAt ?? publishedAt).getTime(),
    expires_at: row.expiresAt?.getTime() ?? NEVER,
    image: (cover && publicVariants(mediaBaseUrl, cover.variants)?.card.url) ?? null,
    blurhash: cover?.blurhash ?? null,
    ...Object.fromEntries(
      category.attributes
        .filter(({ key }) => values[key] !== undefined && values[key] !== null)
        .map(({ key }) => [`attr_${key}`, values[key]]),
    ),
  };
}
