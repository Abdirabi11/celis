import { TestBannedTermsBodySchema } from '@celis/contracts';

import { staffPostNew } from '@/server/route';

export const POST = staffPostNew(TestBannedTermsBodySchema, (api, body) =>
  api.request('POST /v1/admin/banned-terms/test', { body }),
);
