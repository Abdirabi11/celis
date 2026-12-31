import { connection } from 'next/server';

import { LOCALES } from '@celis/i18n';

import { absoluteUrl } from '@/server/seo';

/** Not the search page: its filters make endless addresses, all with the same listings. */
export async function GET(): Promise<Response> {
  // Not while building: a build knows neither the API nor the address of the website.
  await connection();
  return new Response(
    [
      'User-agent: *',
      'Disallow: /api/',
      ...LOCALES.flatMap((locale) =>
        ['search', 'account', 'login', 'auth', 'me', 'post'].map(
          (page) => `Disallow: /${locale}/${page}`,
        ),
      ),
      '',
      `Sitemap: ${absoluteUrl('/sitemap.xml')}`,
      '',
    ].join('\n'),
    { headers: { 'content-type': 'text/plain; charset=utf-8' } },
  );
}
