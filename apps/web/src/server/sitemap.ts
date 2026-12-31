import { LOCALES } from '@celis/i18n';

import { languageUrls } from './seo';

export interface SitemapPage {
  /** Without the language. */
  path: string;
  /** ISO date and time. */
  lastModified?: string;
}

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n';
const modified = (date: string | undefined) => (date ? `<lastmod>${date}</lastmod>` : '');

/** Every page in every language, each with links to the others. */
export function urlSet(pages: SitemapPage[]): string {
  const entries = pages.flatMap(({ path, lastModified }) => {
    const urls = languageUrls(path);
    const links = Object.entries(urls)
      .map(
        ([language, url]) =>
          `<xhtml:link rel="alternate" hreflang="${language}" href="${escape(url)}"/>`,
      )
      .join('');
    return LOCALES.map(
      (locale) =>
        `<url><loc>${escape(urls[locale] ?? '')}</loc>${modified(lastModified)}${links}</url>`,
    );
  });
  return `${HEAD}<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${entries.join('\n')}\n</urlset>\n`;
}

export const sitemapIndex = (urls: string[]) =>
  `${HEAD}<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((url) => `<sitemap><loc>${escape(url)}</loc></sitemap>`)
    .join('\n')}\n</sitemapindex>\n`;

/** Caches in front of this server may keep it for an hour. */
export const xmlResponse = (xml: string) =>
  new Response(xml, {
    headers: {
      'content-type': 'application/xml; charset=utf-8',
      'cache-control': 'public, max-age=0, s-maxage=3600',
    },
  });
