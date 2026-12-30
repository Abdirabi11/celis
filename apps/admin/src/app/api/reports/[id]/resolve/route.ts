import { ResolveReportBodySchema } from '@celis/contracts';

import { staffPost } from '@/server/route';

export const POST = staffPost(ResolveReportBodySchema, (api, id, body) =>
  api.request('POST /v1/admin/reports/{id}/resolve', { path: { id }, body }),
);
