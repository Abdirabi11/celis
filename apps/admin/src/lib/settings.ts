/** "Solar power & lamps" → "solar-power-lamps". */
export const toSlug = (name: string, separator: '-' | '_' = '-'): string =>
  name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, separator)
    .replace(/^[-_]+|[-_]+$/g, '');

/** US dollars as typed, in cents. null: empty. undefined: not an amount. */
export function toCents(text: string): number | null | undefined {
  const amount = text.trim().replaceAll(',', '');
  if (amount === '') return null;
  const match = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(amount);
  if (!match) return undefined;
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}
export const fromCents = (cents: number | null): string =>
  cents === null ? '' : cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);

/** null: empty. NaN when it is not a number, so that the check refuses it. */
export function toNumber(text: string): number | null {
  const trimmed = text.trim();
  return trimmed === '' ? null : Number(trimmed);
}

/** A name in the language of the page; Somali where it is missing, like in the apps. */
export const nameIn = (
  names: { so: string; en: string | null; ar: string | null },
  locale: 'so' | 'en' | 'ar',
): string => names[locale] ?? names.so;
