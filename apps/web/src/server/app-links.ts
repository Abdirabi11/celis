import { LOCALES } from '@celis/i18n';

import type { Config } from './config';

/**
 * The pages that the app opens: the link in the sign-in email (MAGIC_LINK_URL of the API), and
 * listings. Android has the same list in apps/mobile/app.config.ts.
 */
const APP_PAGES = ['/auth/email', '/listing/*', ...LOCALES.map((locale) => `/${locale}/listing/*`)];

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
    details:
      iosApps.length === 0
        ? []
        : [{ appIDs: iosApps, components: APP_PAGES.map((page) => ({ '/': page })) }],
  },
});
