import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';

import { colors, radii, space, tapTarget } from '../theme';

import { Text } from './text';

import type { ColorName } from '../theme';
import type { PressableProps } from 'react-native';

const VARIANTS = {
  primary: { background: 'primary', text: 'primaryText' },
  secondary: { background: 'primarySoft', text: 'primarySoftText' },
  danger: { background: 'danger', text: 'dangerText' },
  /** Less important than the one next to it. */
  plain: { background: 'background', text: 'primary' },
} as const satisfies Record<string, { background: ColorName; text: ColorName }>;

export interface ButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  title: string;
  variant?: keyof typeof VARIANTS;
  /** Shows a spinner and ignores taps. */
  isLoading?: boolean;
}

export function Button({
  title,
  variant = 'primary',
  isLoading = false,
  disabled,
  ...props
}: ButtonProps) {
  const { background, text } = VARIANTS[variant];
  const isDisabled = isLoading || disabled === true;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      {...props}
      disabled={isDisabled}
      accessibilityState={{ disabled: isDisabled, busy: isLoading }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: colors[background] },
        (pressed || isDisabled) && styles.faded,
      ]}
    >
      {isLoading && <ActivityIndicator color={colors[text]} />}
      <Text weight="semibold" color={text} style={styles.title}>
        {title}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: tapTarget,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space(2),
    paddingHorizontal: space(4),
    paddingVertical: space(2),
    borderRadius: radii.md,
  },
  faded: { opacity: 0.6 },
  title: { textAlign: 'center', flexShrink: 1 },
});
