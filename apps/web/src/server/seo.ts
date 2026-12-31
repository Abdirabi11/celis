import { LOCALES } from '@celis/i18n';

import { getConfig } from './config';

import type { Metadata } from 'next';

/** The public address of a page. Only while a page is asked for: builds know no address. */
export const absoluteUrl = (path: string) => `${getConfig().siteUrl}${path}`;

/**
 * The same page in every language, `path` without the language. The address without one leads to the
 * visitor's own, like in the `Link` header that the proxy sends.
 */
export const languageUrls = (path: string): Record<string, string> => ({
  ...Object.fromEntries(LOCALES.map((locale) => [locale, absoluteUrl(`/${locale}${path}`)])),
  'x-default': absoluteUrl(path === '' ? '/' : path),
});

export const alternates = (locale: string, path: string): Metadata['alternates'] => ({
  canonical: absoluteUrl(`/${locale}${path}`),
  languages: languageUrls(path),
});

/** For a <script>: titles come from users, and `</script>` in one must not end it. */
export const jsonLd = (data: object) =>
  JSON.stringify({ '@context': 'https://schema.org', ...data }).replace(/</g, '\\u003c');

export const breadcrumbList = (items: { name: string; url: string }[]) => ({
  '@type': 'BreadcrumbList',
  itemListElement: items.map(({ name, url }, i) => ({
    '@type': 'ListItem',
    position: i + 1,
    name,
    item: url,
  })),
});

export const itemList = (name: string, items: { name: string; url: string }[]) => ({
  '@type': 'ItemList',
  name,
  numberOfItems: items.length,
  itemListElement: items.map((item, i) => ({ '@type': 'ListItem', position: i + 1, ...item })),
});
