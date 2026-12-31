import { actionPost, mediaState } from '@/server/selling';

export const POST = actionPost(async (api, id) =>
  mediaState(await api.request('GET /v1/media/{id}', { path: { id } })),
);
