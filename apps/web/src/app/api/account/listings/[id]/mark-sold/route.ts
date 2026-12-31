import { actionPost, listingState } from '@/server/selling';

export const POST = actionPost(async (api, id) =>
  listingState(await api.request('POST /v1/listings/{id}/mark-sold', { path: { id } })),
);
