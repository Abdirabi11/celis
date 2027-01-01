import { Pressable, StyleSheet, View } from 'react-native';

import { colors, radii, space, tapTarget } from '../theme';

import { Text } from './text';

import type { ReactNode } from 'react';

interface CheckboxProps {
  /** Read out by screen readers. */
  label: string;
  isChecked: boolean;
  onChange: (isChecked: boolean) => void;
  /** The visible text. It can hold links, so it stands next to the box and not in it. */
  children: ReactNode;
  testID?: string;
}

export function Checkbox({ label, isChecked, onChange, children, testID }: CheckboxProps) {
  const toggle = () => {
    onChange(!isChecked);
  };
  return (
    <View style={styles.row}>
      <Pressable
        testID={testID}
        accessibilityRole="checkbox"
        accessibilityLabel={label}
        accessibilityState={{ checked: isChecked }}
        onPress={toggle}
        style={styles.target}
      >
        <View style={[styles.box, isChecked && styles.checked]}>
          {isChecked && (
            <Text size="sm" weight="bold" color="primaryText">
              ✓
            </Text>
          )}
        </View>
      </Pressable>
      <Text style={styles.text} onPress={toggle}>
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space(2) },
  target: {
    width: tapTarget,
    minHeight: tapTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  box: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.lineStrong,
    borderRadius: radii.sm,
    backgroundColor: colors.surface,
  },
  checked: { borderColor: colors.primary, backgroundColor: colors.primary },
  text: { flex: 1, paddingVertical: space(2.5) },
});
