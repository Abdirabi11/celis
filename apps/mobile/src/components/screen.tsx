import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, space } from '../theme';

import type { ReactNode } from 'react';

interface ScreenProps {
  children: ReactNode;
  /** Turn off for screens with a list, which scrolls by itself. */
  isScrollable?: boolean;
}

/** Background, margins and room for the phone's own bars. The header covers the top. */
export function Screen({ children, isScrollable = true }: ScreenProps) {
  const { bottom } = useSafeAreaInsets();
  if (!isScrollable) return <View style={styles.screen}>{children}</View>;
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: bottom + space(4) }]}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space(4), gap: space(4) },
});
