import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { ApiError } from '@celis/api-client';
import type { Schemas } from '@celis/api-client';
import { attributeRows, categoryPath } from '@celis/contracts/catalog';
import { listingIdOf } from '@celis/contracts/listing-url';
import { textDirection } from '@celis/i18n/locales';

import { Button } from '../../components/button';
import { Heading } from '../../components/heading';
import { Icon } from '../../components/icon';
import { Screen } from '../../components/screen';
import { Skeleton } from '../../components/skeleton';
import { Text } from '../../components/text';
import { useLocaleSwitch } from '../../i18n/provider';
import { ageOf } from '../../lib/age';
import { api } from '../../lib/api';
import { useIsOnline } from '../../lib/network';
import { formatPrice } from '../../lib/price';
import { BlockButton, FavoriteButton, ReportButton, ShareButton } from '../../listing/actions';
import { Contact, SafetyTips } from '../../listing/contact';
import { Gallery } from '../../listing/gallery';
import { SellerCard } from '../../listing/seller-card';
import { listingQuery } from '../../queries';
import { openSearch } from '../../search/store';
import { useCatalog } from '../../search/use-catalog';
import { colors, radii, space } from '../../theme';

type Listing = Schemas['ListingDetail'];

export default function ListingScreen() {
  // From a link, the words of the title can follow the ID.
  const { id: part } = useLocalSearchParams<{ id: string }>();
  const id = listingIdOf(part);
  return id === null ? <Gone error={null} /> : <Loaded key={id} id={id} />;
}

function Loaded({ id }: { id: string }) {
  const t = useTranslations();
  const { width } = useWindowDimensions();
  const isOnline = useIsOnline();
  const { data, error, isPending, isFetching, refetch } = useQuery(listingQuery(id));
  // Sold long ago or removed, even if there is still a copy on the phone.
  if (error instanceof ApiError && error.status === 404) return <Gone error={error} />;
  if (data) return <Details listing={data} />;
  if (isPending && isOnline) {
    return (
      <View accessible accessibilityLabel={t('common.loading')} style={styles.screen}>
        <Skeleton height={width} />
        <View style={styles.texts}>
          <Skeleton width="40%" height={32} />
          <Skeleton height={24} />
          <Skeleton height={120} />
        </View>
      </View>
    );
  }
  return (
    <Screen>
      <Text>{t('mobile.listingFailed')}</Text>
      <Button
        title={t('common.retry')}
        variant="secondary"
        isLoading={isFetching && isOnline}
        onPress={() => {
          void refetch();
        }}
      />
    </Screen>
  );
}

/** `details` of the error, for a listing that was online once: where to find similar ones. */
function similarTo(error: ApiError | null): { category: string; city: string } | null {
  const { gone } = (error?.details ?? {}) as { gone?: { category?: unknown; city?: unknown } };
  return typeof gone?.category === 'string' && typeof gone.city === 'string'
    ? { category: gone.category, city: gone.city }
    : null;
}

function Gone({ error }: { error: ApiError | null }) {
  const t = useTranslations();
  const similar = similarTo(error);
  return (
    <Screen>
      <Heading title={t('listing.goneTitle')} text={t('listing.goneText')} />
      {similar && (
        <Button
          testID="similar"
          title={t('listing.similar')}
          onPress={() => {
            openSearch(similar);
          }}
        />
      )}
    </Screen>
  );
}

function Details({ listing }: { listing: Listing }) {
  const t = useTranslations();
  const { bottom } = useSafeAreaInsets();
  const { id, status, title, description, photos, publishedAt, viewer } = listing;
  const isOwn = listing.owner !== null;
  const isActive = status === 'active';
  const isBuyable = isActive && !isOwn;
  const isPublic = isActive || status === 'sold';
  const age = publishedAt === null ? null : ageOf(publishedAt);

  useEffect(() => {
    // Nobody waits for it.
    if (isBuyable) {
      api.request('POST /v1/listings/{id}/view', { path: { id } }).catch(() => undefined);
    }
  }, [id, isBuyable]);

  return (
    <View style={styles.screen}>
      <ScrollView testID="listing-details" contentContainerStyle={styles.content}>
        {photos.length > 0 && <Gallery photos={photos} title={title} />}
        <View style={styles.texts}>
          <StatusNote status={status} />
          <View>
            <Text size="2xl" weight="bold">
              {listing.isFree ? t('browse.free') : formatPrice(listing.priceMinor)}
            </Text>
            {listing.isNegotiable && <Text color="inkMuted">{t('listing.negotiable')}</Text>}
          </View>
          <Text size="xl" weight="semibold" accessibilityRole="header" selectable>
            {title}
          </Text>
          <Text size="sm" color="inkMuted">
            {[
              age && t('listing.posted', { age: t(`age.${age.unit}`, { count: age.count }) }),
              t('listing.views', { count: listing.viewCount }),
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          {isOwn && <Text color="inkMuted">{t('listing.own')}</Text>}
          {isPublic && (
            <View style={styles.actions}>
              {isBuyable && <FavoriteButton listing={listing} />}
              <ShareButton listing={listing} />
            </View>
          )}
          <Section title={t('listing.description')}>
            <Text selectable>{description}</Text>
          </Section>
          <Section title={t('listing.details')}>
            <Attributes listing={listing} />
          </Section>
          <Section title={t('seller.title')}>
            <SellerCard seller={listing.seller} />
          </Section>
          {isBuyable && (
            <Section title={t('nav.safety')} icon>
              <SafetyTips />
            </Section>
          )}
          {isPublic && !isOwn && (
            <View>
              <ReportButton listing={listing} />
              <BlockButton listing={listing} />
            </View>
          )}
        </View>
      </ScrollView>
      {isBuyable && (
        <View style={[styles.contact, { paddingBottom: bottom + space(3) }]}>
          {viewer?.hasBlockedSeller ? (
            <Text>{t('actions.blocked')}</Text>
          ) : (
            <Contact listing={listing} />
          )}
        </View>
      )}
    </View>
  );
}

function StatusNote({ status }: { status: Listing['status'] }) {
  const t = useTranslations('listing');
  if (status === 'active') return null;
  const [title, text] =
    status === 'sold'
      ? (['sold', 'soldText'] as const)
      : status === 'pending_review'
        ? (['pending', 'pendingText'] as const)
        : (['offline', 'offlineText'] as const);
  return (
    <View accessibilityRole="alert" style={styles.note}>
      <Text size="lg" weight="bold" color="warningSoftText">
        {t(title)}
      </Text>
      <Text color="warningSoftText">{t(text)}</Text>
    </View>
  );
}

function Section({
  title,
  icon = false,
  children,
}: {
  title: string;
  icon?: boolean;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionTitle}>
        {icon && <Icon name="shield" size={20} color="success" />}
        <Text size="lg" weight="semibold" accessibilityRole="header">
          {title}
        </Text>
      </View>
      {children}
    </View>
  );
}

function Attributes({ listing }: { listing: Listing }) {
  const t = useTranslations();
  const { locale } = useLocaleSwitch();
  const { categories, cities } = useCatalog();
  const path = categoryPath(categories, listing.category.slug);
  const city = cities.find(({ slug }) => slug === listing.city.slug);
  const district = city?.districts.find(({ slug }) => slug === listing.district?.slug);
  const comma = textDirection(locale) === 'rtl' ? '، ' : ', ';
  // What a category inherits comes first.
  const schemas = new Map(
    path.flatMap(({ attributes }) => attributes).map((one) => [one.key, one]),
  );
  const category = path.at(-1);
  const rows = [
    ...(category ? [{ key: 'category', label: t('search.category'), text: category.name }] : []),
    {
      key: 'condition',
      label: t('search.condition'),
      text: t(`conditions.${listing.condition}`),
    },
    ...attributeRows([...schemas.values()], listing.attributes, {
      yes: t('search.yes'),
      no: t('search.no'),
      list: { format: (items) => items.join(comma) },
    }),
    {
      key: 'place',
      label: t('listing.place'),
      text: [district?.name, city?.name ?? listing.city.slug, listing.landmarkText]
        .filter(Boolean)
        .join(comma),
    },
  ];
  return rows.map(({ key, label, text }) => (
    <View key={key} accessible style={styles.row}>
      <Text color="inkMuted" style={styles.label}>
        {label}
      </Text>
      <Text style={styles.value}>{text}</Text>
    </View>
  ));
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingBottom: space(6) },
  texts: { gap: space(4), padding: space(4) },
  actions: { flexDirection: 'row', gap: space(2) },
  section: { gap: space(2) },
  sectionTitle: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  row: {
    flexDirection: 'row',
    gap: space(3),
    paddingVertical: space(2),
    borderBottomWidth: 1,
    borderColor: colors.line,
  },
  label: { flex: 2 },
  value: { flex: 3 },
  note: {
    gap: space(1),
    padding: space(4),
    borderRadius: radii.md,
    backgroundColor: colors.warningSoft,
  },
  contact: {
    paddingHorizontal: space(4),
    paddingTop: space(3),
    borderTopWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
});
