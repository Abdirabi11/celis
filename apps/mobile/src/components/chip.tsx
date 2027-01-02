import { Pressable, StyleSheet } from 'react-native';

import { colors, radii, space, tapTarget } from '../theme';

import { Icon } from './icon';
import { Text } from './text';

interface ChipProps {
  title: string;
  /** Number of results that it would give. */
  count?: number | undefined;
  /** For choices. Without it, the chip is a button. */
  isSelected?: boolean;
  /** Tapping it takes the filter away. The value is what screen readers say. */
  removeLabel?: string;
  onPress: () => void;
  testID?: string;
}

export function Chip({ title, count, isSelected, removeLabel, onPress, testID }: ChipProps) {
  const color = isSelected ? 'primaryText' : 'ink';
  return (
    <Pressable
      testID={testID}
      accessibilityRole={isSelected === undefined ? 'button' : 'checkbox'}
      accessibilityLabel={
        removeLabel ?? (count === undefined ? title : `${title}, ${String(count)}`)
      }
      accessibilityState={isSelected === undefined ? {} : { checked: isSelected }}
      onPress={onPress}
      style={[styles.chip, isSelected && styles.selected]}
    >
      <Text size="sm" weight="medium" color={color}>
        {title}
      </Text>
      {count !== undefined && (
        <Text size="sm" color={isSelected ? 'primaryText' : 'inkMuted'}>
          {String(count)}
        </Text>
      )}
      {removeLabel !== undefined && <Icon name="close" size={16} color={color} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: tapTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1.5),
    paddingHorizontal: space(3.5),
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
  },
  selected: { borderColor: colors.primary, backgroundColor: colors.primary },
});
