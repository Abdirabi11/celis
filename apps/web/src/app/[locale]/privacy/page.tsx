import { getLocale } from 'next-intl/server';

import { LEGAL_VERSIONS } from '@celis/contracts';
import { LEGAL_DOCUMENTS } from '@celis/i18n/legal';

import { LegalPage } from '@/components/legal-page';

import type { Metadata } from 'next';

/** A CDN asks again: after an update the scripts have other names. */
export const revalidate = 3600;

export async function generateMetadata(): Promise<Metadata> {
  // Not in search engines while it is a draft.
  return {
    title: LEGAL_DOCUMENTS.privacy[await getLocale()].title,
    robots: { index: false },
  };
}

export default async function PrivacyPage() {
  return (
    <LegalPage
      document="privacy"
      locale={await getLocale()}
      version={LEGAL_VERSIONS.privacyVersion}
    />
  );
}
