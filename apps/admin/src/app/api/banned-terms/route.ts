import { CreateBannedTermBodySchema } from '@celis/contracts';

import { staffPostNew } from '@/server/route';

export const POST = staffPostNew(CreateBannedTermBodySchema, (api, body) =>
  api.request('POST /v1/admin/banned-terms', { body }),
);
