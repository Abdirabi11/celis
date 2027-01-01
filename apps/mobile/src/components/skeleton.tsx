import { StyleSheet, View } from 'react-native';

import { colors, radii } from '../theme';

import type { DimensionValue } from 'react-native';

interface SkeletonProps {
  width?: DimensionValue;
  height: number;
}

/** Place of something that is loading. It does not move: that costs frames on a slow phone. */
export function Skeleton({ width = '100%', height }: SkeletonProps) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.block, { width, height }]}
    />
  );
}

const styles = StyleSheet.create({
  block: { borderRadius: radii.sm, backgroundColor: colors.line },
});
