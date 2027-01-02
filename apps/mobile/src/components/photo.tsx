import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { markShown, wasShown } from '../lib/low-data';
import { colors, logical, radii, space } from '../theme';

import { Text } from './text';

import type { StyleProp, ViewStyle } from 'react-native';

interface PhotoProps {
  url: string | null;
  blurhash: string | null;
  /** Read out by screen readers. Empty for pictures that say nothing new. */
  label?: string;
  /** What "show photo" belongs to. */
  title: string;
  isLowData: boolean;
  contentFit?: 'cover' | 'contain';
  /** Has to give a size: nothing may move when the photo arrives. */
  style: StyleProp<ViewStyle>;
}

/**
 * Blurred colours first, then the photo. In low-data mode the photo waits for a tap. Kept in memory
 * and on the phone, so no photo is loaded twice.
 */
export function Photo({
  url,
  blurhash,
  label = '',
  title,
  isLowData,
  contentFit = 'cover',
  style,
}: PhotoProps) {
  const t = useTranslations('browse');
  // The address and not just "yes": a list uses this row again for another listing.
  const [wanted, setWanted] = useState<string | null>(null);
  const isWaiting = url !== null && isLowData && wanted !== url && !wasShown(url);
  return (
    <View style={[styles.frame, style]}>
      <Image
        source={isWaiting ? null : url}
        placeholder={blurhash ? { blurhash } : null}
        placeholderContentFit="cover"
        contentFit={contentFit}
        cachePolicy="memory-disk"
        // Without it, a reused row shows the picture of the listing before.
        recyclingKey={url}
        accessible={label !== ''}
        accessibilityLabel={label}
        style={logical.fill}
      />
      {isWaiting && (
        <Pressable
          testID="show-photo"
          accessibilityRole="button"
          accessibilityLabel={`${t('showPhoto')}: ${title}`}
          onPress={() => {
            markShown(url);
            setWanted(url);
          }}
          style={styles.ask}
        >
          <View style={styles.pill}>
            <Text size="sm" weight="medium">
              {t('showPhoto')}
            </Text>
          </View>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { overflow: 'hidden', backgroundColor: colors.line },
  ask: {
    ...logical.fill,
    alignItems: 'center',
    justifyContent: 'flex-end',
    padding: space(2),
  },
  pill: {
    paddingHorizontal: space(3),
    paddingVertical: space(1),
    borderRadius: radii.full,
    backgroundColor: colors.surface,
  },
});
