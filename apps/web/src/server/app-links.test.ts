import { expect, it } from 'vitest';

import { androidAssetLinks, appleAppSiteAssociation } from './app-links';

it('names the apps that may open our links', () => {
  const androidApps = [{ packageName: 'so.celis.app', fingerprint: 'AB:CD' }];
  expect(androidAssetLinks({ androidApps })).toEqual([
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: 'so.celis.app',
        sha256_cert_fingerprints: ['AB:CD'],
      },
    },
  ]);
  expect(appleAppSiteAssociation({ iosApps: ['ABCDE12345.so.celis.app'] })).toEqual({
    applinks: {
      details: [
        {
          appIDs: ['ABCDE12345.so.celis.app'],
          components: [
            { '/': '/auth/email' },
            { '/': '/listing/*' },
            { '/': '/so/listing/*' },
            { '/': '/en/listing/*' },
            { '/': '/ar/listing/*' },
          ],
        },
      ],
    },
  });
});

it('is valid and empty without apps', () => {
  expect(androidAssetLinks({ androidApps: [] })).toEqual([]);
  expect(appleAppSiteAssociation({ iosApps: [] })).toEqual({ applinks: { details: [] } });
});
