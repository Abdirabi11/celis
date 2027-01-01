import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { colors, radii } from '../theme';

import { Text } from './text';

const SIZE = 64;

/** The photo, or the first letter of the name. Choosing a photo comes with the upload tools. */
export function Avatar({ name, url }: { name: string; url: string | null }) {
  if (url) return <Image source={url} cachePolicy="disk" style={styles.circle} />;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.circle}
    >
      <Text size="xl" weight="bold" color="primarySoftText">
        {Array.from(name.trim())[0]?.toLocaleUpperCase() ?? '?'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    width: SIZE,
    height: SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.full,
    backgroundColor: colors.primarySoft,
  },
});
