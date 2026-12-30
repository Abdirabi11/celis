import { queueQuery } from '@/server/queue';
import { staffGet } from '@/server/route';

/** More cases, for a queue that is being worked off. */
export const GET = staffGet((api, request) =>
  api.request('GET /v1/admin/queue', {
    query: queueQuery(Object.fromEntries(request.nextUrl.searchParams)),
  }),
);
