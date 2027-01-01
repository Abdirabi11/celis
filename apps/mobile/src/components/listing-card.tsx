import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import { useTranslations } from 'use-intl';

import type { Schemas } from '@celis/api-client';

import { formatPrice } from '../lib/price';
import { colors, radii, space } from '../theme';

import { Card } from './card';
import { Text } from './text';

const IMAGE = 96;

export function ListingCard({ listing }: { listing: Schemas['ListingCard'] }) {
  const t = useTranslations('browse');
  const { title, priceMinor, city, district, image, blurhash } = listing;
  return (
    <Card accessible style={styles.card}>
      <Image
        source={image}
        placeholder={blurhash ? { blurhash } : null}
        contentFit="cover"
        cachePolicy="disk"
        // Without it, a reused row shows the picture of the listing before.
        recyclingKey={listing.id}
        style={styles.image}
      />
      <View style={styles.texts}>
        <Text weight="bold">{priceMinor === 0 ? t('free') : formatPrice(priceMinor)}</Text>
        <Text numberOfLines={2}>{title}</Text>
        <Text size="sm" color="inkMuted" numberOfLines={1}>
          {district ? `${district}, ${city}` : city}
        </Text>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', gap: space(3), padding: space(2) },
  image: {
    width: IMAGE,
    height: IMAGE,
    borderRadius: radii.md,
    backgroundColor: colors.line,
  },
  texts: { flex: 1, gap: space(1) },
});
