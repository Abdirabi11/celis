import type { Locale } from '@celis/i18n';

/** "$1,250", "$12.50". Latin digits everywhere, as on banknotes and in phone numbers. */
export function formatPrice(amountMinor: number, currency: string, locale: Locale): string {
  const format = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
    trailingZeroDisplay: 'stripIfInteger',
    numberingSystem: 'latn',
  });
  // Not always cents: some currencies have no smaller unit.
  const digits = format.resolvedOptions().maximumFractionDigits ?? 2;
  return format.format(amountMinor / 10 ** digits);
}

/** For programs: "95.5". */
export function priceValue(amountMinor: number, currency: string): string {
  const { maximumFractionDigits: digits = 2 } = new Intl.NumberFormat('en', {
    style: 'currency',
    currency,
  }).resolvedOptions();
  return String(amountMinor / 10 ** digits);
}

const MINUTE = 60_000;
const UNITS = [
  ['year', 365 * 24 * 60 * MINUTE],
  ['month', 30 * 24 * 60 * MINUTE],
  ['week', 7 * 24 * 60 * MINUTE],
  ['day', 24 * 60 * MINUTE],
  ['hour', 60 * MINUTE],
  ['minute', MINUTE],
] as const;

/** "5 minutes ago". On the server only: browsers on phones often do not know Somali. */
export function formatAge(since: Date, locale: Locale, now = Date.now()): string {
  const age = Math.max(0, now - since.getTime());
  const [unit, length] = UNITS.find(([, size]) => age >= size) ?? ['minute', MINUTE];
  const format = new Intl.RelativeTimeFormat(`${locale}-u-nu-latn`, { numeric: 'auto' });
  return format.format(-Math.floor(age / length), unit);
}
