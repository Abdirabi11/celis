import { Pressable, StyleSheet } from 'react-native';

import { tapTarget } from '../theme';

import { Icon } from './icon';

import type { IconName } from './icon';

interface IconButtonProps {
  icon: IconName;
  /** Read out by screen readers: there is no visible text. */
  label: string;
  onPress: () => void;
  isDisabled?: boolean;
  testID?: string;
}

export function IconButton({ icon, label, onPress, isDisabled = false, testID }: IconButtonProps) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isDisabled }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, (pressed || isDisabled) && styles.faded]}
    >
      <Icon name={icon} size={22} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: tapTarget,
    height: tapTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  faded: { opacity: 0.35 },
});
