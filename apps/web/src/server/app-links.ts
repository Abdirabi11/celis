import type { Config } from './config';

/** Page of the link in the sign-in email (MAGIC_LINK_URL of the API). The only one the app opens. */
const EMAIL_LINK = '/auth/email';

/** https://developers.google.com/digital-asset-links: lets Android open our links in the app. */
export const androidAssetLinks = ({ androidApps }: Pick<Config, 'androidApps'>) =>
  androidApps.map(({ packageName, fingerprint }) => ({
    relation: ['delegate_permission/common.handle_all_urls'],
    target: {
      namespace: 'android_app',
      package_name: packageName,
      sha256_cert_fingerprints: [fingerprint],
    },
  }));

/** The same for iOS ("universal links"), which reads the pages from here. */
export const appleAppSiteAssociation = ({ iosApps }: Pick<Config, 'iosApps'>) => ({
  applinks: {
    details: iosApps.length === 0 ? [] : [{ appIDs: iosApps, components: [{ '/': EMAIL_LINK }] }],
  },
});
