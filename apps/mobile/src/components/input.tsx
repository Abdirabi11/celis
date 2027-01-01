import { StyleSheet, TextInput, View } from 'react-native';

import { colors, radii, space, tapTarget, textStyle } from '../theme';

import { Text } from './text';

import type { TextInputProps } from 'react-native';

export interface InputProps extends Omit<TextInputProps, 'accessibilityLabel'> {
  label: string;
  hint?: string;
  error?: string | undefined;
  /** For phone numbers, emails and codes: written from left to right in Arabic too. */
  isLatin?: boolean;
}

export function Input({ label, hint, error, isLatin = false, style, ...props }: InputProps) {
  const help = error ?? hint;
  return (
    <View style={styles.field}>
      <Text size="sm" weight="medium">
        {label}
      </Text>
      <TextInput
        placeholderTextColor={colors.inkMuted}
        accessibilityHint={help}
        {...props}
        accessibilityLabel={label}
        style={[styles.input, isLatin && styles.latin, error ? styles.wrong : null, style]}
      />
      {help ? (
        <Text
          size="sm"
          color={error ? 'danger' : 'inkMuted'}
          accessibilityLiveRegion={error ? 'polite' : 'none'}
        >
          {help}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: space(1) },
  input: {
    ...textStyle('base'),
    // A fixed line height cuts Arabic letters off inside Android's input.
    lineHeight: undefined,
    minHeight: tapTarget,
    paddingHorizontal: space(3),
    paddingVertical: space(2),
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    color: colors.ink,
    textAlign: 'start',
  },
  latin: { writingDirection: 'ltr' },
  wrong: { borderColor: colors.danger },
});
