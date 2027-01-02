import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, space } from '../theme';

import type { ReactNode } from 'react';

/** For screens that put more than a title on top. */
export function TopBar({ children }: { children: ReactNode }) {
  const { top } = useSafeAreaInsets();
  return <View style={[styles.bar, { paddingTop: top + space(2) }]}>{children}</View>;
}

const styles = StyleSheet.create({
  bar: {
    gap: space(2),
    paddingHorizontal: space(4),
    paddingBottom: space(2),
    borderBottomWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
});
