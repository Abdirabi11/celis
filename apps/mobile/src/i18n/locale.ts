import { getLocales } from 'expo-localization';
import { I18nManager } from 'react-native';

import { DEFAULT_LOCALE, isLocale, textDirection } from '@celis/i18n/locales';
import type { Locale } from '@celis/i18n/locales';

import { storage } from '../lib/storage';

const KEY = 'locale';

/** The chosen language, otherwise the first of the phone's languages that we have, or Somali. */
export function readLocale(): Locale {
  const saved = storage.getString(KEY);
  if (saved && isLocale(saved)) return saved;
  const codes = getLocales().map(({ languageCode }) => languageCode ?? '');
  return codes.find(isLocale) ?? DEFAULT_LOCALE;
}

/**
 * Tells the phone which way the screens face. It only follows at the next start. Both calls are
 * needed: a phone set to Arabic would otherwise also turn Somali around.
 */
export function applyDirection(locale: Locale) {
  const isRtl = textDirection(locale) === 'rtl';
  I18nManager.allowRTL(isRtl);
  I18nManager.forceRTL(isRtl);
}

export function saveLocale(locale: Locale) {
  storage.set(KEY, locale);
  applyDirection(locale);
}

/** The screens still face the other way than the language. */
export const needsRestart = (locale: Locale) =>
  (textDirection(locale) === 'rtl') !== I18nManager.getConstants().isRTL;
