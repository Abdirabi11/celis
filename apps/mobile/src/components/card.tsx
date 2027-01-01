import { StyleSheet, View } from 'react-native';

import { colors, radii, space } from '../theme';

import type { ViewProps } from 'react-native';

export function Card({ style, ...props }: ViewProps) {
  return <View {...props} style={[styles.card, style]} />;
}

const styles = StyleSheet.create({
  card: {
    gap: space(2),
    padding: space(4),
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
  },
});
