import { Pressable, StyleSheet, View } from 'react-native';

import { colors, radii, space, tapTarget } from '../theme';

import { Text } from './text';

export interface Option<T extends string> {
  value: T;
  title: string;
  hint?: string | undefined;
}
interface OptionsProps<T extends string> {
  options: readonly Option<T>[];
  selected: T | null;
  onSelect: (value: T) => void;
}

/** One of a few. All are visible, with large rows: no menu to find and open. */
export function Options<T extends string>({ options, selected, onSelect }: OptionsProps<T>) {
  return (
    <View accessibilityRole="radiogroup" style={styles.list}>
      {options.map(({ value, title, hint }) => {
        const isSelected = value === selected;
        return (
          <Pressable
            key={value}
            testID={`option-${value}`}
            accessibilityRole="radio"
            accessibilityLabel={hint ? `${title}, ${hint}` : title}
            accessibilityState={{ checked: isSelected }}
            onPress={() => {
              onSelect(value);
            }}
            style={[styles.option, isSelected && styles.selected]}
          >
            <View style={[styles.dot, isSelected && styles.dotSelected]} />
            <View style={styles.texts}>
              <Text size="lg" weight={isSelected ? 'semibold' : 'normal'}>
                {title}
              </Text>
              {hint ? (
                <Text size="sm" color="inkMuted">
                  {hint}
                </Text>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const DOT = 20;
const styles = StyleSheet.create({
  list: { gap: space(2) },
  option: {
    minHeight: tapTarget + space(3),
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    paddingHorizontal: space(4),
    paddingVertical: space(2),
    borderWidth: 2,
    borderColor: colors.line,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
  },
  selected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  dot: {
    width: DOT,
    height: DOT,
    borderWidth: 2,
    borderColor: colors.lineStrong,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
  },
  dotSelected: { borderWidth: 6, borderColor: colors.primary },
  texts: { flex: 1 },
});
