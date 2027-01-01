import { createContext, use, useEffect, useMemo, useState } from 'react';
import { IntlProvider } from 'use-intl';

import { APP_MESSAGES } from '@celis/i18n/app';
import type { Locale } from '@celis/i18n/locales';

import { applyDirection, readLocale, saveLocale } from './locale';
import { installPluralRules } from './plural-rules';

import type { ReactNode } from 'react';

installPluralRules();

interface LocaleSwitch {
  locale: Locale;
  setLocale: (locale: Locale) => void;
}
const LocaleContext = createContext<LocaleSwitch | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState(readLocale);

  useEffect(() => {
    applyDirection(locale);
  }, [locale]);

  const value = useMemo<LocaleSwitch>(
    () => ({
      locale,
      setLocale: (next) => {
        saveLocale(next);
        setLocale(next);
      },
    }),
    [locale],
  );

  return (
    <LocaleContext value={value}>
      <IntlProvider locale={locale} messages={APP_MESSAGES[locale]} timeZone="Africa/Mogadishu">
        {children}
      </IntlProvider>
    </LocaleContext>
  );
}

export function useLocaleSwitch(): LocaleSwitch {
  const value = use(LocaleContext);
  if (!value) throw new Error('useLocaleSwitch needs I18nProvider');
  return value;
}
