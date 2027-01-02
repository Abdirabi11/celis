import type { ListingCondition, ListingDetail } from '@celis/contracts';
import { listingPath } from '@celis/contracts/listing-url';
import type { Locale } from '@celis/i18n';

import { priceValue } from './format';
import { absoluteUrl, alternates } from './seo';

import type { Metadata } from 'next';

const OG_LOCALES: Record<Locale, string> = { so: 'so_SO', en: 'en_US', ar: 'ar_AR' };
const DESCRIPTION_MAX = 200;

/** What a link shows in WhatsApp, Facebook and search results. */
export function listingMetadata(
  listing: ListingDetail,
  locale: Locale,
  /** In that language. */
  texts: { price: string; condition: string; place: string },
): Metadata {
  const { id, status } = listing;
  const path = listingPath(id, listing.title);
  const title = `${listing.title} – ${texts.price}`;
  const words = `${texts.condition} · ${texts.place}. ${listing.description.replace(/\s+/g, ' ')}`;
  const description =
    words.length > DESCRIPTION_MAX ? `${words.slice(0, DESCRIPTION_MAX - 1).trimEnd()}…` : words;
  // The small one: previews load on the same slow networks, and WhatsApp skips heavy pictures.
  const card = listing.photos[0]?.variants.card;
  const images = card && [
    { url: card.url, width: card.w, height: card.h, type: 'image/webp', alt: listing.title },
  ];
  return {
    title,
    description,
    alternates: alternates(locale, path),
    openGraph: {
      type: 'website',
      siteName: 'Celis',
      locale: OG_LOCALES[locale],
      url: absoluteUrl(`/${locale}${path}`),
      title,
      description,
      ...(images ? { images } : {}),
    },
    twitter: {
      card: images ? 'summary_large_image' : 'summary',
      title,
      description,
      ...(images ? { images } : {}),
    },
    // Only the seller sees the others.
    ...(status === 'active' || status === 'sold' ? {} : { robots: { index: false } }),
  };
}

const ITEM_CONDITIONS: Record<ListingCondition, string> = {
  new: 'NewCondition',
  like_new: 'UsedCondition',
  good: 'UsedCondition',
  fair: 'UsedCondition',
  for_parts: 'DamagedCondition',
};

/** schema.org Product with its Offer. */
export function productData(
  listing: ListingDetail,
  locale: Locale,
  names: { category: string; city: string },
) {
  const { id, title, description, priceMinor, currency, condition, status, photos } = listing;
  const url = absoluteUrl(`/${locale}${listingPath(id, title)}`);
  return {
    '@type': 'Product',
    name: title,
    description,
    category: names.category,
    image: photos.map(({ variants }) => variants.full.url),
    url,
    offers: {
      '@type': 'Offer',
      price: priceValue(priceMinor, currency),
      priceCurrency: currency,
      availability: `https://schema.org/${status === 'active' ? 'InStock' : 'SoldOut'}`,
      itemCondition: `https://schema.org/${ITEM_CONDITIONS[condition]}`,
      areaServed: names.city,
      url,
    },
  };
}
