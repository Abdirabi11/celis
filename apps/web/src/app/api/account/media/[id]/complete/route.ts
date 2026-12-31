import { actionPost, mediaState } from '@/server/selling';

export const POST = actionPost(async (api, id) =>
  mediaState(await api.request('POST /v1/media/{id}/complete', { path: { id } })),
);
