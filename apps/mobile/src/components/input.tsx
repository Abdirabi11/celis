import { StyleSheet, TextInput, View } from 'react-native';

import { colors, radii, space, tapTarget, textStyle } from '../theme';

import { Text } from './text';

import type { TextInputProps } from 'react-native';

export interface InputProps extends Omit<TextInputProps, 'accessibilityLabel'> {
  label: string;
  hint?: string;
  error?: string | undefined;
  /** Fixed text in front, such as the code of the country. */
  prefix?: string;
  /** For phone numbers, emails and codes: written from left to right in Arabic too. */
  isLatin?: boolean;
}

export function Input({
  label,
  hint,
  error,
  prefix,
  isLatin = false,
  style,
  ...props
}: InputProps) {
  const help = error ?? hint;
  const input = (
    <TextInput
      placeholderTextColor={colors.inkMuted}
      accessibilityHint={help}
      {...props}
      accessibilityLabel={label}
      style={[
        styles.input,
        isLatin && styles.latin,
        error ? styles.wrong : null,
        prefix ? styles.afterPrefix : null,
        style,
      ]}
    />
  );
  return (
    <View style={styles.field}>
      <Text size="sm" weight="medium">
        {label}
      </Text>
      {prefix ? (
        // "+252 61…" reads from left to right in Arabic too.
        <View style={styles.prefixed}>
          <Text color="inkMuted">{prefix}</Text>
          {input}
        </View>
      ) : (
        input
      )}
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
  prefixed: { flexDirection: 'row', alignItems: 'center', gap: space(2), direction: 'ltr' },
  afterPrefix: { flex: 1 },
  latin: { writingDirection: 'ltr' },
  wrong: { borderColor: colors.danger },
});
