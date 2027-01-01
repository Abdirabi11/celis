import { Text as NativeText, StyleSheet } from 'react-native';

import { colors, textStyle } from '../theme';

import type { ColorName, TextSize, TextWeight } from '../theme';
import type { TextProps as NativeTextProps } from 'react-native';

export interface TextProps extends NativeTextProps {
  size?: TextSize;
  weight?: TextWeight;
  color?: ColorName;
}

/** All text of the app. Grows with the text size set on the phone. */
export function Text({ size = 'base', weight, color = 'ink', style, ...props }: TextProps) {
  return (
    <NativeText
      {...props}
      style={[styles.text, textStyle(size, weight), { color: colors[color] }, style]}
    />
  );
}

const styles = StyleSheet.create({
  text: { textAlign: 'start' },
});
