import { notFound } from 'next/navigation';
import { z } from 'zod';

import { ApiError } from '@celis/api-client';

import { ListingPage } from '@/components/moderation/listing-page';
import { getLocale } from '@/server/messages';
import { loadReview } from '@/server/review';
import { openSection, withApi } from '@/server/staff';

export default async function ListingReviewPage({ params }: { params: Promise<{ id: string }> }) {
  await openSection('/listings');
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const locale = await getLocale();
  const view = await withApi('review', (api) => loadReview(api, id, locale)).catch(
    (error: unknown) => {
      if (error instanceof ApiError && error.status === 404) notFound();
      throw error;
    },
  );
  return <ListingPage key={id} view={view} />;
}
