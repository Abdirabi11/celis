import { I18nManager } from 'react-native';

import { fontWeights, radii, spacingUnit, typeScale } from '@celis/ui-tokens';

import type { TextStyle, ViewStyle } from 'react-native';

export { colors, radii, tapTarget } from '@celis/ui-tokens';
export type { ColorName } from '@celis/ui-tokens';

export type TextSize = keyof typeof typeScale;
export type TextWeight = keyof typeof fontWeights;

/** `space(4)` is 16, like `p-4` on the web. */
export const space = (steps: number) => steps * spacingUnit;

export function textStyle(size: TextSize, weight: TextWeight = 'normal'): TextStyle {
  const [fontSize, lineHeight] = typeScale[size];
  return { fontSize, lineHeight, fontWeight: fontWeights[weight] };
}

interface Sides {
  start?: number;
  end?: number;
}
/*
 * Logical styles: "start" is the side where reading begins, so right in Arabic. React Native
 * turns these around by itself; the lint rule `celis-native/logical-styles` refuses "left" and
 * "right". The helpers are for what is more than one property.
 */
export const logical = {
  padding: ({ start = 0, end = 0 }: Sides): ViewStyle => ({
    paddingStart: start,
    paddingEnd: end,
  }),
  margin: ({ start = 0, end = 0 }: Sides): ViewStyle => ({ marginStart: start, marginEnd: end }),
  /** Rounded on one side only, e.g. the first of two joined buttons. */
  rounded: (side: 'start' | 'end', radius: number = radii.md): ViewStyle =>
    side === 'start'
      ? { borderTopStartRadius: radius, borderBottomStartRadius: radius }
      : { borderTopEndRadius: radius, borderBottomEndRadius: radius },
  /** Covers what is around it, like StyleSheet.absoluteFill. */
  fill: { position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 } satisfies ViewStyle,
  /** For pictures that point somewhere, such as arrows. Not for clocks, ticks or logos. */
  mirrored: (): ViewStyle =>
    I18nManager.getConstants().isRTL ? { transform: [{ scaleX: -1 }] } : {},
};
