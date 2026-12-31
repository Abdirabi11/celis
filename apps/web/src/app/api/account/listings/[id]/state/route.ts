import { RouteError } from '@/server/route';
import { actionPost, listingState } from '@/server/selling';

/** Where a listing of one's own stands. */
export const POST = actionPost(async (api, id) => {
  const listing = await api.request('GET /v1/listings/{id}', { path: { id } });
  if (!listing.owner) throw new RouteError(404, 'NOT_FOUND');
  return listingState(listing);
});
