import Constants from 'expo-constants';

import { listingPath } from '@celis/contracts/listing-url';
import type { Locale } from '@celis/i18n/locales';

/** Set by app.config.ts from SITE_URL. */
const { siteUrl } = (Constants.expoConfig?.extra ?? {}) as { siteUrl?: string };
const SITE = (siteUrl ?? 'http://localhost:3001').replace(/\/+$/, '');

/** The page of a listing on the website: opens in this app, or in a browser without it. */
export const listingUrl = (locale: Locale, { id, title }: { id: string; title: string }) =>
  `${SITE}/${locale}${listingPath(id, title)}`;
