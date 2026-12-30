/**
 * Design tokens of the public apps. Plain numbers and hex colours, because React Native reads
 * them too; the website gets them as a Tailwind theme (`@celis/ui-tokens/tailwind.css`).
 */

/** Pairs are named like shadcn/ui: `primary` is a surface, `primaryText` what is written on it. */
export const colors = {
  background: '#f8fafb',
  surface: '#ffffff',
  ink: '#14212b',
  inkMuted: '#526270',
  primary: '#005f87',
  primaryText: '#ffffff',
  primarySoft: '#dcedf6',
  primarySoftText: '#0a4059',
  line: '#dbe3e8',
  /** Edges of inputs: 3:1 against the surface (WCAG 1.4.11). */
  lineStrong: '#7b8b97',
  danger: '#b3261e',
  dangerText: '#ffffff',
  dangerSoft: '#fdecea',
  success: '#17683f',
  successSoft: '#e2f4ea',
  warningSoft: '#fff1cc',
  warningSoftText: '#5c4300',
} as const;
export type ColorName = keyof typeof colors;

/** Text on background, as they are used. A test checks the contrast. */
export const textPairs: readonly (readonly [text: ColorName, background: ColorName])[] = [
  ['ink', 'background'],
  ['ink', 'surface'],
  ['inkMuted', 'background'],
  ['inkMuted', 'surface'],
  ['primary', 'surface'],
  ['primary', 'background'],
  ['primaryText', 'primary'],
  ['primarySoftText', 'primarySoft'],
  ['danger', 'surface'],
  ['danger', 'dangerSoft'],
  ['dangerText', 'danger'],
  ['success', 'successSoft'],
  ['warningSoftText', 'warningSoft'],
];

/** Step of all distances, in pixels: `p-4` is 16. */
export const spacingUnit = 4;
/** Smallest side of anything to tap (blueprint §1.5: large tap targets). */
export const tapTarget = 44;

export const radii = { sm: 6, md: 10, lg: 14, full: 9999 } as const;

/** Size and line height in pixels. Inputs use `base`: iOS zooms into anything smaller. */
export const typeScale = {
  xs: [12, 16],
  sm: [14, 20],
  base: [16, 24],
  lg: [18, 26],
  xl: [22, 30],
  '2xl': [28, 36],
} as const satisfies Record<string, readonly [size: number, lineHeight: number]>;

export const fontWeights = { normal: 400, medium: 500, semibold: 600, bold: 700 } as const;
