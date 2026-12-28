/**
 * Somali mobile numbering plan (+252): two-digit network prefixes followed by a
 * 7-digit subscriber number, i.e. 9 national digits (e.g. +252 61 2345678).
 *
 * TODO(NCA): verify every row against the current National Communications
 * Authority numbering plan before launch. Prefix assignments change (mergers,
 * new licences) and some ranges below come from operator marketing material
 * rather than the official plan. Unknown-but-mobile-looking prefixes map to
 * "other" and still route through the aggregator.
 *
 * Used for: operator detection (OTP routing, §2.5), display formatting, and
 * rejecting landlines / non-mobile ranges for SMS.
 */

export const SOMALI_COUNTRY_CODE = '252';

/** National significant number length for mobile numbers. */
export const SOMALI_MOBILE_NSN_LENGTH = 9;

export const OPERATORS = [
  'hormuud',
  'telesom',
  'somtel',
  'golis',
  'somnet',
  'nationlink',
  'other',
] as const;

export type Operator = (typeof OPERATORS)[number];

export interface PrefixRow {
  prefix: string;
  operator: Operator;
  /** Where the network mainly operates; informational. */
  region: string;
}

export const SOMALI_MOBILE_PREFIXES: readonly PrefixRow[] = [
  {
    prefix: '61',
    operator: 'hormuud',
    region: 'south-central (Banadir, Jubbaland, South West, Hirshabelle, Galmudug)',
  },
  { prefix: '77', operator: 'hormuud', region: 'south-central' },
  { prefix: '63', operator: 'telesom', region: 'Somaliland' },
  { prefix: '62', operator: 'somtel', region: 'south-central and Somaliland' },
  { prefix: '65', operator: 'somtel', region: 'south-central and Somaliland' },
  { prefix: '66', operator: 'somtel', region: 'south-central and Somaliland' },
  { prefix: '90', operator: 'golis', region: 'Puntland' },
  { prefix: '68', operator: 'somnet', region: 'south-central' },
  { prefix: '69', operator: 'nationlink', region: 'south-central and Puntland' },
  // Mobile-looking ranges whose operator is not confirmed yet (TODO(NCA)).
  { prefix: '64', operator: 'other', region: 'unconfirmed' },
  { prefix: '67', operator: 'other', region: 'unconfirmed' },
  { prefix: '70', operator: 'other', region: 'unconfirmed' },
  { prefix: '71', operator: 'other', region: 'unconfirmed' },
  { prefix: '79', operator: 'other', region: 'unconfirmed' },
];
