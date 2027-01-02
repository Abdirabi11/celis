import { PackageXIcon, ShieldCheckIcon } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { cache } from 'react';

import { REPORT_REASONS } from '@celis/contracts';
import type { ListingDetail, ListingGone } from '@celis/contracts';
import { categoryPath, attributeRows } from '@celis/contracts/catalog';
import { listingIdOf, listingPath } from '@celis/contracts/listing-url';
import { safetyTips } from '@celis/i18n';
import type { Locale } from '@celis/i18n';

import { Breadcrumbs } from '@/components/browse/breadcrumbs';
import { BlockButton } from '@/components/listing/block-button';
import { CardStrip } from '@/components/listing/card-strip';
import { Contact } from '@/components/listing/contact';
import { FavoriteButton } from '@/components/listing/favorite-button';
import { Gallery } from '@/components/listing/gallery';
import { ReportButton } from '@/components/listing/report-button';
import { SellerSummary } from '@/components/listing/seller-summary';
import { ShareButton } from '@/components/listing/share-button';
import { ViewBeacon } from '@/components/listing/view-beacon';
import { PlainMessages } from '@/components/plain-messages';
import { buttonClass, Card, EmptyState } from '@/components/ui';
import { NO_FILTERS, searchHref } from '@/lib/search-url';
import { describeError } from '@/server/api';
import { getCatalog } from '@/server/catalog';
import { formatAge, formatPrice } from '@/server/format';
import { findListing } from '@/server/listing';
import { listingMetadata, productData } from '@/server/listing-seo';
import { findListings } from '@/server/listings';
import { placeholderOf } from '@/server/placeholder';
import { absoluteUrl, breadcrumbList, jsonLd } from '@/server/seo';
import { currentViewer } from '@/server/viewer';

import type { Metadata } from 'next';

type Props = PageProps<'/[locale]/listing/[slug]'>;

const SIMILAR = 8;
const SIMILAR_KEEP = 300;
/** The API changes both times together when it publishes. */
const EDITED_AFTER_MS = 60 * 60 * 1000;

/** Once for the head and the page. */
const load = cache(async (part: string) => {
  const id = listingIdOf(part);
  if (id === null) return null;
  const { session, forwardedFor } = await currentViewer();
  return findListing(id, session, forwardedFor);
});

/** The names and texts of a listing in one language. */
const describe = cache(async (listing: ListingDetail, locale: Locale) => {
  const [{ categories, cities }, t] = await Promise.all([getCatalog(locale), getTranslations()]);
  const path = categoryPath(categories, listing.category.slug);
  const city = cities.find(({ slug }) => slug === listing.city.slug);
  const district = city?.districts.find(({ slug }) => slug === listing.district?.slug);
  return {
    path,
    city: city?.name ?? listing.city.slug,
    place: [district?.name, city?.name ?? listing.city.slug].filter(Boolean).join(' · '),
    price: listing.isFree
      ? t('browse.free')
      : formatPrice(listing.priceMinor, listing.currency, locale),
    condition: t(`conditions.${listing.condition}`),
  };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await load((await params).slug);
  if (!found) return {};
  if (found.gone) {
    const t = await getTranslations('listing');
    return { title: t('goneTitle'), robots: { index: false } };
  }
  const locale = await getLocale();
  return listingMetadata(found.listing, locale, await describe(found.listing, locale));
}

export default async function ListingPage({ params }: Props) {
  const found = await load((await params).slug);
  if (!found) notFound();
  // The proxy answers with status 410.
  return found.gone ? <Gone {...found.gone} /> : <Details listing={found.listing} />;
}

async function Gone({ category, city }: ListingGone['gone']) {
  const locale = await getLocale();
  const t = await getTranslations();
  return (
    <div className="space-y-8">
      <EmptyState
        icon={<PackageXIcon />}
        title={t('listing.goneTitle')}
        text={t('listing.goneText')}
      >
        <Link
          href={searchHref(locale, { ...NO_FILTERS, category, city })}
          prefetch={false}
          className={buttonClass()}
        >
          {t('browse.seeAll')}
        </Link>
      </EmptyState>
      <Similar category={category} city={city} />
    </div>
  );
}

async function Similar({
  category,
  city,
  except,
}: {
  category: string;
  city: string;
  except?: string;
}) {
  const locale = await getLocale();
  const t = await getTranslations();
  const cards = await findListings(
    locale,
    { ...NO_FILTERS, category, city },
    // The same for everybody who looks at this category; one more, because of `except`.
    { limit: SIMILAR + 1, keepFor: SIMILAR_KEEP },
  ).then(
    (results) => results.cards.filter(({ id }) => id !== except).slice(0, SIMILAR),
    (error: unknown) => {
      // The page is good without them.
      console.error('Similar listings could not be loaded', describeError(error));
      return [];
    },
  );
  return <CardStrip title={t('listing.similar')} cards={cards} showPhoto={t('browse.showPhoto')} />;
}

async function Details({ listing }: { listing: ListingDetail }) {
  const locale = await getLocale();
  const [t, { path, city, place, price, condition }] = await Promise.all([
    getTranslations(),
    describe(listing, locale),
  ]);
  const { id, title, status, seller, viewer, photos, publishedAt } = listing;
  const isOwn = listing.owner !== null;
  const isSold = status === 'sold';
  const isOnline = status === 'active';
  const url = absoluteUrl(`/${locale}${listingPath(id, title)}`);
  const loginHref = `/${locale}/login?next=${encodeURIComponent(`/${locale}${listingPath(id, title)}`)}`;

  const crumbs = [
    { name: t('common.home'), href: `/${locale}` },
    ...path.map(({ slug, name }) => ({
      name,
      href: `/${locale}/${listing.city.slug}/${slug}`,
    })),
    { name: title, href: `/${locale}${listingPath(id, title)}` },
  ];
  const structured = jsonLd({
    '@graph': [
      breadcrumbList(crumbs.map(({ name, href }) => ({ name, url: absoluteUrl(href) }))),
      productData(listing, locale, { category: path.at(-1)?.name ?? '', city }),
    ],
  });
  const attributes = attributeRows(
    // What a category inherits comes first.
    [...new Map(path.flatMap((one) => one.attributes).map((one) => [one.key, one])).values()],
    listing.attributes,
    {
      yes: t('search.yes'),
      no: t('search.no'),
      list: new Intl.ListFormat(locale, { type: 'unit' }),
    },
  );
  const rows = [
    { key: 'condition', label: t('search.condition'), text: condition },
    ...attributes,
    {
      key: 'place',
      label: t('listing.place'),
      // "Hodan · Mogadishu, near Bakaara market"
      text: [place, listing.landmarkText].filter(Boolean).join(', '),
    },
  ];
  const ago = (time: string) => formatAge(new Date(time), locale);
  const isEdited =
    publishedAt !== null &&
    Date.parse(listing.updatedAt) - Date.parse(publishedAt) > EDITED_AFTER_MS;

  return (
    <PlainMessages>
      <article className="space-y-6">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structured }} />
        <Breadcrumbs label={t('browse.path')} items={crumbs} />
        {isSold && <Banner title={t('listing.sold')} text={t('listing.soldText')} />}
        {status === 'pending_review' && (
          <Banner title={t('listing.pending')} text={t('listing.pendingText')} />
        )}
        {!isSold && !isOnline && status !== 'pending_review' && (
          <Banner title={t('listing.offline')} text={t('listing.offlineText')} />
        )}
        <div className="grid gap-6 md:grid-cols-5">
          <div className="min-w-0 md:col-span-3">
            {photos.length > 0 && (
              <Gallery
                title={title}
                photos={photos.map(({ mediaId, blurhash, variants }, i) => ({
                  id: mediaId,
                  card: { url: variants.card.url, w: variants.card.w },
                  full: { url: variants.full.url, w: variants.full.w, h: variants.full.h },
                  avif: { url: variants.fullAvif.url, w: variants.fullAvif.w },
                  placeholder: placeholderOf(blurhash),
                  label: t('listing.photoOf', { number: i + 1, count: photos.length }),
                }))}
                texts={{
                  photos: t('listing.photos'),
                  previous: t('listing.previous'),
                  next: t('listing.next'),
                  showPhoto: t('browse.showPhoto'),
                }}
              />
            )}
          </div>
          <div className="min-w-0 space-y-4 md:col-span-2">
            <div className="space-y-1">
              <h1 className="text-xl font-bold break-words">
                <bdi>{title}</bdi>
              </h1>
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <bdi className="text-2xl font-bold">{price}</bdi>
                {listing.isNegotiable && (
                  <span className="rounded-full bg-primary-soft px-3 py-1 text-sm font-medium text-primary-soft-text">
                    {t('listing.negotiable')}
                  </span>
                )}
              </p>
              <p>{place}</p>
              <p className="text-sm text-ink-muted">
                {[
                  publishedAt && t('listing.posted', { age: ago(publishedAt) }),
                  isEdited && t('listing.updated', { age: ago(listing.updatedAt) }),
                  t('listing.views', { count: listing.viewCount }),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
            {isOwn && (
              <p className="text-ink-muted">
                {t('listing.own')}{' '}
                <Link
                  href={`/${locale}/me/listings?listing=${id}`}
                  prefetch={false}
                  className="text-primary underline underline-offset-4"
                >
                  {t('mine.title')}
                </Link>
              </p>
            )}
            {isOnline && !isOwn && (
              <>
                {viewer?.hasBlockedSeller ? (
                  <p>{t('actions.blocked')}</p>
                ) : (
                  <Contact
                    listingId={id}
                    channels={(['call', 'whatsapp'] as const).filter(
                      (channel) => listing.contactPrefs[channel],
                    )}
                    isSignedIn={viewer !== null}
                    loginHref={loginHref}
                    tips={safetyTips(locale).map(({ text }) => text)}
                  />
                )}
                <p className="flex items-start gap-2 text-sm">
                  <ShieldCheckIcon aria-hidden className="mt-0.5 size-5 shrink-0 text-success" />
                  <span>
                    {t('listing.payAfter')}{' '}
                    <Link
                      href={`/${locale}/safety`}
                      prefetch={false}
                      className="underline underline-offset-4"
                    >
                      {t('nav.safety')}
                    </Link>
                  </span>
                </p>
              </>
            )}
            <div className="flex flex-wrap gap-2">
              {isOnline && !isOwn && (
                <FavoriteButton
                  listingId={id}
                  initial={viewer && viewer.isFavorite}
                  loginHref={loginHref}
                />
              )}
              {(isOnline || isSold) && <ShareButton title={title} url={url} />}
              {(isOnline || isSold) && !isOwn && (
                <ReportButton
                  listingId={id}
                  reasons={REPORT_REASONS}
                  isSignedIn={viewer !== null}
                  loginHref={loginHref}
                />
              )}
            </div>
          </div>
          <div className="min-w-0 space-y-6 md:col-span-3">
            <section>
              <h2 className="text-lg font-semibold">{t('listing.description')}</h2>
              <p dir="auto" className="mt-2 break-words whitespace-pre-line">
                {listing.description}
              </p>
            </section>
            <section>
              <h2 className="text-lg font-semibold">{t('listing.details')}</h2>
              <table className="mt-2 w-full">
                <tbody className="divide-y">
                  {rows.map(({ key, label, text }) => (
                    <tr key={key}>
                      <th
                        scope="row"
                        className="w-2/5 py-2 pe-3 text-start align-top font-normal text-ink-muted"
                      >
                        {label}
                      </th>
                      <td className="py-2 break-words">
                        <bdi>{text}</bdi>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
          <div className="min-w-0 md:col-span-2">
            <Card>
              <section aria-label={t('seller.title')} className="space-y-4">
                <h2 className="text-lg font-semibold">{t('seller.title')}</h2>
                <SellerSummary seller={seller} />
                <div className="flex flex-wrap gap-2">
                  <Link
                    href={`/${locale}/u/${seller.id}`}
                    prefetch={false}
                    className={buttonClass('outline')}
                  >
                    {t('seller.seeAll')}
                  </Link>
                  {!isOwn && (
                    <BlockButton
                      sellerId={seller.id}
                      isBlocked={viewer && viewer.hasBlockedSeller}
                      loginHref={loginHref}
                    />
                  )}
                </div>
              </section>
            </Card>
          </div>
        </div>
        <Similar category={listing.category.slug} city={listing.city.slug} except={id} />
        {isOnline && !isOwn && <ViewBeacon listingId={id} />}
      </article>
    </PlainMessages>
  );
}

function Banner({ title, text }: { title: string; text: string }) {
  return (
    <div role="note" className="rounded-md bg-warning-soft p-4 text-warning-soft-text">
      <p className="text-lg font-bold">{title}</p>
      <p>{text}</p>
    </div>
  );
}
