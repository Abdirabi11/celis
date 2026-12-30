import { DEFAULT_ADMIN_LOCALE, isAdminLocale } from '@celis/i18n/admin';
import type { AdminLocale } from '@celis/i18n/admin';

import type { CookieReader } from './session';

export const LOCALE_COOKIE = '__Host-celis_staff_locale';

export function currentLocale(cookies: CookieReader): AdminLocale {
  const value = cookies.get(LOCALE_COOKIE)?.value;
  return isAdminLocale(value) ? value : DEFAULT_ADMIN_LOCALE;
}
