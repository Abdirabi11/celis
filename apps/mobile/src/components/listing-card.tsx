import { router } from 'expo-router';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslations } from 'use-intl';

import type { Schemas } from '@celis/api-client';

import { ageOf } from '../lib/age';
import { formatPrice } from '../lib/price';
import { colors, radii, space, textStyle } from '../theme';

import { Photo } from './photo';
import { Text } from './text';

/** All cards of a list have the same size, known before anything has loaded. */
export interface CardSize {
  width: number;
  height: number;
}

const PADDING = space(2);
const [PRICE, TITLE, PLACE] = ['base', 'sm', 'xs'] as const;
const lineOf = (size: typeof PRICE | typeof TITLE | typeof PLACE) =>
  textStyle(size).lineHeight ?? 0;

/** `fontScale`: how much larger the phone is set to show text. */
export const cardSize = (width: number, fontScale: number): CardSize => ({
  width,
  // A square photo; the price, two lines of title, place and age.
  height:
    width +
    Math.ceil((lineOf(PRICE) + 2 * lineOf(TITLE) + 2 * lineOf(PLACE)) * fontScale) +
    2 * PADDING,
});

interface ListingCardProps {
  /** Saved listings also have a status. */
  listing: Schemas['ListingCard'] & { status?: 'active' | 'sold' };
  size: CardSize;
  isLowData: boolean;
}

/** `memo`: a new page of the list must not draw the cards again that are there already. */
export const ListingCard = memo(function ListingCard({
  listing,
  size,
  isLowData,
}: ListingCardProps) {
  const t = useTranslations();
  const { id, title, priceMinor, city, district, image, blurhash, publishedAt } = listing;
  const { unit, count } = ageOf(publishedAt);
  const price = priceMinor === 0 ? t('browse.free') : formatPrice(priceMinor);
  const place = district ? `${district}, ${city}` : city;
  const isSold = listing.status === 'sold';
  return (
    <View style={[styles.card, size]}>
      <Pressable
        testID="listing"
        accessibilityRole="button"
        accessibilityLabel={[isSold && t('listing.sold'), title, price, place]
          .filter(Boolean)
          .join(', ')}
        android_ripple={{ color: colors.line }}
        onPress={() => {
          router.push(`/listing/${id}`);
        }}
        style={[styles.texts, { paddingTop: size.width + PADDING }]}
      >
        <Text size={PRICE} weight="bold" numberOfLines={1}>
          {price}
        </Text>
        <Text size={TITLE} numberOfLines={2}>
          {title}
        </Text>
        <Text size={PLACE} color="inkMuted" numberOfLines={1} style={styles.place}>
          {place}
        </Text>
        <Text size={PLACE} color="inkMuted" numberOfLines={1}>
          {t(`age.${unit}`, { count })}
        </Text>
      </Pressable>
      {/* Lies over the button, and lets taps through unless it has one of its own. */}
      <View pointerEvents="box-none" style={styles.photo}>
        <View pointerEvents={isLowData ? 'box-none' : 'none'}>
          <Photo
            url={image}
            blurhash={blurhash}
            title={title}
            isLowData={isLowData}
            style={{ width: size.width, height: size.width }}
          />
        </View>
        {isSold && (
          <View pointerEvents="none" style={styles.sold}>
            <Text size="xs" weight="semibold" color="warningSoftText">
              {t('listing.sold')}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  card: { overflow: 'hidden', borderRadius: radii.md, backgroundColor: colors.surface },
  texts: { flex: 1, paddingHorizontal: PADDING, paddingBottom: PADDING },
  place: { marginTop: 'auto' },
  photo: { position: 'absolute', top: 0, start: 0 },
  sold: {
    position: 'absolute',
    top: space(2),
    start: space(2),
    paddingHorizontal: space(2),
    paddingVertical: space(0.5),
    borderRadius: radii.full,
    backgroundColor: colors.warningSoft,
  },
});
