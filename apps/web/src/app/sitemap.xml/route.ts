import { connection } from 'next/server';

import { createApi } from '@/server/api';
import { absoluteUrl } from '@/server/seo';
import { sitemapIndex, xmlResponse } from '@/server/sitemap';

export async function GET(): Promise<Response> {
  // Not while building: a build knows neither the API nor the address of the website.
  await connection();
  const { listingPages } = await createApi({ keepFor: 3600 }).request('GET /v1/sitemap');
  const files = [
    'places.xml',
    ...Array.from({ length: listingPages }, (_, page) => `listings-${String(page)}.xml`),
  ];
  return xmlResponse(sitemapIndex(files.map((file) => absoluteUrl(`/sitemaps/${file}`))));
}
