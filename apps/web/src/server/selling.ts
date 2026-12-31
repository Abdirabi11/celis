import { z } from 'zod';

import type { CelisClient, ResponseOf } from '@celis/api-client';

import type { ListingState, MediaState } from '@/lib/selling/selling-api';

import { idOf, userPost } from './route';

import type { WithId } from './route';

/** Only what the posting flow looks at: phones pay for every byte. */
export const listingState = (listing: ResponseOf<'PATCH /v1/listings/{id}'>): ListingState => ({
  id: listing.id,
  status: listing.status,
  title: listing.title,
  updatedAt: listing.updatedAt,
  rejectionReason: listing.owner?.rejectionReason ?? null,
});

export const mediaState = (media: ResponseOf<'GET /v1/media/{id}'>): MediaState => ({
  id: media.id,
  status: media.status,
  rejectionReason: media.rejectionReason,
  url: media.variants?.card.url ?? null,
});

/** Something that is done with one listing or upload, without a body. */
export const actionPost = (run: (api: CelisClient, id: string) => Promise<unknown>) =>
  userPost(
    z.strictObject({}),
    async (api, _body, context: WithId) => run(api, await idOf(context)),
    { withDetails: true },
  );
