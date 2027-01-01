import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getLocale, getTranslations } from 'next-intl/server';

import { textDirection } from '@celis/i18n';

import { BottomNav } from '@/components/bottom-nav';
import { ErrorTextsProvider } from '@/components/error-texts';
import { Footer } from '@/components/footer';
import { Header } from '@/components/header';
import { InstallPrompt } from '@/components/install-prompt';
import { OfflineBanner } from '@/components/offline-banner';
import { routing } from '@/i18n/routing';
import { arabic, latin } from '@/lib/fonts';
import { PHOTO_SCRIPT } from '@/lib/photo-script';
import { INSTALL_SCRIPT } from '@/lib/pwa/install';

import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

import '../globals.css';

interface Props {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}

export const generateStaticParams = () => routing.locales.map((locale) => ({ locale }));

export const viewport: Viewport = { themeColor: '#ffffff', viewportFit: 'cover' };

export async function generateMetadata(): Promise<Metadata> {
  const [t, locale] = await Promise.all([getTranslations('home'), getLocale()]);
  return {
    title: { default: `Celis: ${t('title')}`, template: '%s · Celis' },
    description: t('text'),
    applicationName: 'Celis',
    manifest: `/${locale}/manifest.webmanifest`,
    icons: { icon: '/icon.svg', apple: '/icons/apple-touch-icon.png' },
    appleWebApp: { title: 'Celis', statusBarStyle: 'default' },
    // Prices and years are not phone numbers.
    formatDetection: { telephone: false },
  };
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const [common, errors, pwa] = await Promise.all([
    getTranslations('common'),
    getTranslations('errors'),
    getTranslations('pwa'),
  ]);
  return (
    <html
      lang={locale}
      dir={textDirection(locale)}
      className={`${latin.variable} ${arabic.variable}`}
      // The script below adds attributes before React looks at the page.
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: `${PHOTO_SCRIPT};${INSTALL_SCRIPT}` }} />
      </head>
      <body className="flex min-h-dvh flex-col font-sans text-base antialiased">
        <a
          href="#content"
          className="sr-only rounded-md bg-surface p-3 focus:not-sr-only focus:absolute focus:z-30"
        >
          {common('skip')}
        </a>
        <Header />
        <main
          id="content"
          tabIndex={-1}
          className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 outline-none"
        >
          <ErrorTextsProvider
            value={{ title: errors('title'), text: errors('text'), retry: common('retry') }}
          >
            {children}
          </ErrorTextsProvider>
        </main>
        <Footer />
        <OfflineBanner text={common('offline')} />
        <InstallPrompt
          texts={{
            title: pwa('installTitle'),
            text: pwa('installText'),
            install: pwa('install'),
            later: pwa('later'),
          }}
        />
        <BottomNav />
      </body>
    </html>
  );
}
