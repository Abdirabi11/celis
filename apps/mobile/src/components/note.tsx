import { StyleSheet, View } from 'react-native';

import { colors, radii, space } from '../theme';

import type { ReactNode } from 'react';

const TONES = {
  info: colors.primarySoft,
  warning: colors.warningSoft,
  danger: colors.dangerSoft,
} as const;

/** A box that stands out, for what people should know before they go on. */
export function Note({
  tone = 'info',
  children,
  testID,
}: {
  tone?: keyof typeof TONES;
  children: ReactNode;
  testID?: string;
}) {
  return (
    <View testID={testID} style={[styles.note, { backgroundColor: TONES[tone] }]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  note: { gap: space(2), padding: space(3), borderRadius: radii.md },
});
