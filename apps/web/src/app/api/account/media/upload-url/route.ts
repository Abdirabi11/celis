import { UploadUrlBodySchema } from '@celis/contracts';

import { userPost } from '@/server/route';

/** The photo itself goes straight to the storage, not through this server. */
export const POST = userPost(UploadUrlBodySchema.omit({ kind: true }), (api, file) =>
  api.request('POST /v1/media/upload-url', { body: { ...file, kind: 'listing' } }),
);
