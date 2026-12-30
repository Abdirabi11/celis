import { defineRouting } from 'next-intl/routing';

import { DEFAULT_LOCALE, LOCALES } from '@celis/i18n';

/** `/so`, `/en` and `/ar`. `/` goes to the language of the cookie, then of the browser, then Somali. */
export const routing = defineRouting({
  locales: LOCALES,
  defaultLocale: DEFAULT_LOCALE,
  localePrefix: 'always',
  localeCookie: { name: 'celis_locale', maxAge: 365 * 24 * 3600, sameSite: 'lax' },
});
