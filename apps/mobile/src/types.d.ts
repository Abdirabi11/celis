/// <reference types="expo/types" />
import type { AppMessages } from '@celis/i18n/app';
import type { Locale } from '@celis/i18n/locales';

declare module 'use-intl' {
  interface AppConfig {
    Locale: Locale;
    Messages: AppMessages;
  }
}

declare module '@tanstack/react-query' {
  interface Register {
    queryMeta: {
      /**
       * Keep the answer on the phone, for the next start and for when there is no internet.
       * `favorites`: of a listing, only when it is saved; otherwise every one ever opened would stay.
       */
      persist?: boolean | 'favorites';
    };
  }
}
