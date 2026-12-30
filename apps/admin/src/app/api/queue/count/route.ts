import { queueQuery } from '@/server/queue';
import { staffGet } from '@/server/route';

/** The live count. The proxy does not take it for activity: a timer asks. */
export const GET = staffGet(async (api, request) => {
  const query = queueQuery(Object.fromEntries(request.nextUrl.searchParams));
  const { total } = await api.request('GET /v1/admin/queue', { query: { ...query, limit: 1 } });
  return { total };
});
