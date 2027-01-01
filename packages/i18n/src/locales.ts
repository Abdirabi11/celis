/** Supported locales (blueprint §1.5). Somali is the default. */
export const LOCALES = ['so', 'en', 'ar'] as const;

export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = 'so';

const RTL_LOCALES: ReadonlySet<Locale> = new Set<Locale>(['ar']);

export function isLocale(value: string): value is Locale {
  return (LOCALES as readonly string[]).includes(value);
}

export function textDirection(locale: Locale): 'ltr' | 'rtl' {
  return RTL_LOCALES.has(locale) ? 'rtl' : 'ltr';
}

/** For a value inside a translated text: its direction does not mix with that of the sentence. */
export const isolate = (value: string, direction: 'ltr' | 'auto' = 'auto') =>
  `${direction === 'ltr' ? '\u2066' : '\u2068'}${value}\u2069`;
