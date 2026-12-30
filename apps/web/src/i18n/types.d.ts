import type { Locale } from '@celis/i18n';
import type { AppMessages } from '@celis/i18n/app';

declare module 'next-intl' {
  interface AppConfig {
    Locale: Locale;
    Messages: AppMessages;
  }
}
