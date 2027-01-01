import { appleAppSiteAssociation } from '@/server/app-links';
import { getConfig } from '@/server/config';

/** From the settings of the running server, not of the build. */
export const dynamic = 'force-dynamic';

export const GET = () =>
  Response.json(appleAppSiteAssociation(getConfig()), {
    headers: { 'cache-control': 'public, max-age=3600' },
  });
