import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Three apps that can be installed side by side. `so.celis.app` is a placeholder until the
 * brand is decided; it cannot change any more once the app is in a store.
 */
const VARIANTS = {
  development: { name: 'Celis Dev', id: 'so.celis.app.dev', scheme: 'celis-dev' },
  preview: { name: 'Celis Preview', id: 'so.celis.app.preview', scheme: 'celis-preview' },
  production: { name: 'Celis', id: 'so.celis.app', scheme: 'celis' },
} as const;
type Variant = keyof typeof VARIANTS;

function readVariant(): Variant {
  const value = process.env.APP_VARIANT ?? 'development';
  if (!Object.hasOwn(VARIANTS, value)) {
    throw new Error(`APP_VARIANT must be one of ${Object.keys(VARIANTS).join(', ')}`);
  }
  return value as Variant;
}

/** What testers and buyers get must not be built without these addresses, or with unencrypted ones. */
function checkAddresses(variant: Variant) {
  if (variant === 'development') return;
  for (const name of ['EXPO_PUBLIC_API_URL', 'SITE_URL']) {
    if (!process.env[name]?.startsWith('https://')) {
      throw new Error(`${name} must be an https:// address for the ${variant} app`);
    }
  }
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const variant = readVariant();
  checkAddresses(variant);
  const { name, id, scheme } = VARIANTS[variant];
  // Made by `eas init`; not a secret. Without it the app builds, but gets no updates.
  const projectId = process.env.EAS_PROJECT_ID;
  // The website's links that open the app. Only https links can: phones check them with the website.
  const site = process.env.SITE_URL;
  const host = site?.startsWith('https://') ? new URL(site).host : undefined;

  return {
    ...config,
    name,
    slug: 'celis',
    platforms: ['android', 'ios'],
    // `celis://` opens every variant; the other one picks a single one of them.
    scheme: [...new Set([scheme, 'celis'])],
    version: '0.1.0',
    orientation: 'portrait',
    userInterfaceStyle: 'light',
    icon: './assets/icon.png',
    android: {
      package: id,
      adaptiveIcon: { foregroundImage: './assets/icon-foreground.png', backgroundColor: '#005f87' },
      ...(host
        ? {
            intentFilters: [
              {
                action: 'VIEW',
                autoVerify: true,
                // The link in the sign-in email, and listings. For iOS the website has the same
                // list: apps/web/src/server/app-links.ts.
                data: [
                  { scheme: 'https', host, path: '/auth/email' },
                  ...['', '/so', '/en', '/ar'].map((locale) => ({
                    scheme: 'https',
                    host,
                    pathPrefix: `${locale}/listing/`,
                  })),
                ],
                category: ['BROWSABLE', 'DEFAULT'],
              },
            ],
          }
        : {}),
      // The cache holds the user's saved and own listings; they do not belong in a cloud backup.
      allowBackup: false,
      // Added by the template, used by nothing here.
      blockedPermissions: [
        'android.permission.READ_EXTERNAL_STORAGE',
        'android.permission.WRITE_EXTERNAL_STORAGE',
        'android.permission.VIBRATE',
        // "Draw over other apps": only the developer menu needs it.
        ...(variant === 'development' ? [] : ['android.permission.SYSTEM_ALERT_WINDOW']),
      ],
    },
    ios: {
      bundleIdentifier: id,
      ...(host ? { associatedDomains: [`applinks:${host}`] } : {}),
      // Only HTTPS, which needs no export permit.
      config: { usesNonExemptEncryption: false },
    },
    plugins: [
      'expo-router',
      'expo-secure-store',
      'expo-localization',
      'expo-image',
      [
        'expo-image-picker',
        {
          // Shown by iPhones with their question. Somali first, as in the app.
          cameraPermission:
            'Si aad sawir uga qaaddo waxa aad iibinayso. / To take photos of what you sell.',
          photosPermission:
            'Si aad sawirro ugu darto xayeysiiska. / To add photos to your listings.',
          // Only photos, no videos.
          microphonePermission: false,
        },
      ],
    ],
    // An update only reaches apps with the same native code. So: raise `version` whenever a
    // native module or this file changes.
    runtimeVersion: { policy: 'appVersion' },
    updates: projectId
      ? { url: `https://u.expo.dev/${projectId}`, fallbackToCacheTimeout: 0 }
      : { enabled: false },
    extra: {
      // For the links that people share.
      siteUrl: site ?? 'http://localhost:3001',
      ...(projectId ? { eas: { projectId } } : {}),
    },
  };
};
