import { digitsOnly } from '@celis/contracts/phone';

/** "61 234 5678" while typing. The country is fixed, so a pasted one is taken off. */
export function formatNational(typed: string): string {
  const digits = digitsOnly(typed)
    .replace(/^(00)?252/, '')
    .replace(/^0/, '')
    .slice(0, 9);
  return [digits.slice(0, 2), digits.slice(2, 5), digits.slice(5)].filter(Boolean).join(' ');
}
