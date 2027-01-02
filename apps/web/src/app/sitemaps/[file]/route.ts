import { categoryPath } from '@celis/contracts/catalog';
import { listingPath } from '@celis/contracts/listing-url';
import { DEFAULT_LOCALE } from '@celis/i18n';

import { createApi } from '@/server/api';
import { getCatalog } from '@/server/catalog';
import { urlSet, xmlResponse } from '@/server/sitemap';
import type { SitemapPage } from '@/server/sitemap';

const KEEP = 3600;

/** The parts of /sitemap.xml: `places.xml`, `listings-0.xml`, `listings-1.xml`, … */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ file: string }> },
): Promise<Response> {
  const { file } = await params;
  const page = /^listings-(\d{1,4})\.xml$/.exec(file)?.[1];
  const pages =
    file === 'places.xml' ? await places() : page === undefined ? [] : await listings(Number(page));
  return pages.length > 0 ? xmlResponse(urlSet(pages)) : new Response('Not found', { status: 404 });
}

async function listings(page: number): Promise<SitemapPage[]> {
  const found = await createApi({ keepFor: KEEP }).request('GET /v1/sitemap/listings', {
    query: { page },
  });
  return found.listings.map(({ id, title, updatedAt }) => ({
    path: listingPath(id, title),
    lastModified: updatedAt,
  }));
}

/** The home page, information, and each city and category with something for sale. */
async function places(): Promise<SitemapPage[]> {
  const [{ places: online }, { categories, cities }] = await Promise.all([
    createApi({ keepFor: KEEP }).request('GET /v1/sitemap'),
    getCatalog(DEFAULT_LOCALE),
  ]);
  /** Path → the newest listing on it. Categories above show the listings of those below. */
  const newest = new Map<string, string>();
  for (const { city, category, lastListedAt } of online) {
    if (!cities.some(({ slug }) => slug === city)) continue;
    for (const { slug } of categoryPath(categories, category)) {
      const path = `/${city}/${slug}`;
      if (lastListedAt > (newest.get(path) ?? '')) newest.set(path, lastListedAt);
    }
  }
  return [
    ...['', '/safety', '/terms', '/privacy'].map((path) => ({ path })),
    ...[...newest].map(([path, lastModified]) => ({ path, lastModified })),
  ];
}
