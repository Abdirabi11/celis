import { z } from 'zod';

/** Listings in one part of the sitemap. Each becomes one address per language. */
export const SITEMAP_PAGE_SIZE = 2000;

/** GET /v1/sitemap: what the website tells search engines about, besides single listings. */
export const SitemapResponseSchema = z
  .object({
    /** Pages of GET /v1/sitemap/listings. */
    listingPages: z.number().int().nonnegative(),
    /** Every city and category (leaves, by slug) with at least one listing online. */
    places: z.array(
      z.object({ city: z.string(), category: z.string(), lastListedAt: z.iso.datetime() }),
    ),
  })
  .meta({ id: 'SitemapResponse' });
export type SitemapResponse = z.infer<typeof SitemapResponseSchema>;

export const SitemapListingsQuerySchema = z.object({
  /** From 0. */
  page: z.coerce.number().int().min(0).max(10_000).default(0),
});
export type SitemapListingsQuery = z.infer<typeof SitemapListingsQuerySchema>;

/** GET /v1/sitemap/listings: listings online, oldest first. Empty after the last page. */
export const SitemapListingsResponseSchema = z
  .object({
    listings: z.array(
      // The title is part of the address.
      z.object({ id: z.uuid(), title: z.string(), updatedAt: z.iso.datetime() }),
    ),
  })
  .meta({ id: 'SitemapListingsResponse' });
export type SitemapListingsResponse = z.infer<typeof SitemapListingsResponseSchema>;
