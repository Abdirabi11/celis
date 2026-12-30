import type { ApiLocale, LocalizedNames } from '@celis/contracts';

const LOCALES = ['so', 'en', 'ar'] as const satisfies readonly ApiLocale[];

/** Rows with one language each, as one object. `fallback`: when even Somali is missing. */
export function localized(
  rows: readonly { locale: string; name: string }[],
  fallback: string,
): LocalizedNames {
  const nameIn = (locale: ApiLocale) => rows.find((row) => row.locale === locale)?.name ?? null;
  return { so: nameIn('so') ?? fallback, en: nameIn('en'), ar: nameIn('ar') };
}

/** The other way round: no row for a language without a text. */
export const perLocale = (names: LocalizedNames): { locale: ApiLocale; name: string }[] =>
  LOCALES.flatMap((locale) => {
    const name = names[locale];
    return name === null ? [] : [{ locale, name }];
  });
