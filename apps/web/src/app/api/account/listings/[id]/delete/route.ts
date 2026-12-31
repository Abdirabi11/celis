import { actionPost } from '@/server/selling';

export const POST = actionPost((api, id) =>
  api.request('DELETE /v1/listings/{id}', { path: { id } }),
);
