import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';

import { textDirection } from '@celis/i18n';
import { colors } from '@celis/ui-tokens';

import { routing } from '@/i18n/routing';

import type { MetadataRoute } from 'next';

export const dynamic = 'force-static';
export const generateStaticParams = () => routing.locales.map((locale) => ({ locale }));

/** What the phone shows when Celis is installed, in the language it was installed in. */
export async function GET(_request: Request, { params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return new Response(null, { status: 404 });
  const t = await getTranslations({ locale });
  const icon = (file: string, size: number, purpose: 'any' | 'maskable') => ({
    src: `/icons/${file}.png`,
    sizes: `${String(size)}x${String(size)}`,
    type: 'image/png',
    purpose,
  });
  const manifest = {
    // One app, whatever its language.
    id: '/',
    name: `Celis: ${t('home.title')}`,
    short_name: 'Celis',
    description: t('home.text'),
    lang: locale,
    dir: textDirection(locale),
    start_url: `/${locale}`,
    scope: '/',
    display: 'standalone',
    theme_color: colors.surface,
    background_color: colors.background,
    categories: ['shopping'],
    icons: [
      icon('icon-192', 192, 'any'),
      icon('icon-512', 512, 'any'),
      icon('maskable-512', 512, 'maskable'),
    ],
    shortcuts: [
      { name: t('nav.search'), url: `/${locale}/search` },
      { name: t('sell.title'), url: `/${locale}/post` },
      { name: t('favorites.title'), url: `/${locale}/me/favorites` },
    ],
  } satisfies MetadataRoute.Manifest;
  return new Response(JSON.stringify(manifest), {
    headers: {
      'content-type': 'application/manifest+json; charset=utf-8',
      'cache-control': 'public, max-age=86400',
    },
  });
}
