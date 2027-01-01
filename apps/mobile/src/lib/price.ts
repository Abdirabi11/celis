/**
 * "$1,250", "$12.50": Latin digits in all languages, as on banknotes. Written by hand because
 * Hermes formats currencies differently on Android and iOS. All our prices are in USD.
 */
export function formatPrice(amountMinor: number): string {
  const cents = amountMinor % 100;
  const dollars = String((amountMinor - cents) / 100).replace(/\B(?=(\d{3})+$)/g, ',');
  return cents === 0 ? `$${dollars}` : `$${dollars}.${String(cents).padStart(2, '0')}`;
}
