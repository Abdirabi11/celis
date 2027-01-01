import { Pressable, StyleSheet } from 'react-native';

import { logical, space, tapTarget } from '../theme';

import { Text } from './text';

interface RowProps {
  title: string;
  value?: string | undefined;
  /** Without it, the row only shows something. */
  onPress?: () => void;
  testID?: string;
}

/** One line of a menu. */
export function Row({ title, value, onPress, testID }: RowProps) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={value ? `${title}, ${value}` : title}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <Text style={styles.title}>{title}</Text>
      {value ? <Text color="inkMuted">{value}</Text> : null}
      {onPress ? (
        <Text color="inkMuted" style={logical.mirrored()}>
          ›
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: tapTarget, flexDirection: 'row', alignItems: 'center', gap: space(2) },
  pressed: { opacity: 0.6 },
  title: { flex: 1 },
});
