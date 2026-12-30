import * as rootParams from 'next/root-params';
import { hasLocale } from 'next-intl';
import { getRequestConfig } from 'next-intl/server';

import { APP_MESSAGES } from '@celis/i18n/app';

import { routing } from './routing';

export default getRequestConfig(async ({ locale: asked }) => {
  const requested = asked ?? (await rootParams.locale());
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  return { locale, messages: APP_MESSAGES[locale], timeZone: 'Africa/Mogadishu' };
});
