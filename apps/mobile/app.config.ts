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

/** What testers and buyers get must not be built without an API, or with an unencrypted one. */
function checkApiUrl(variant: Variant) {
  if (variant === 'development') return;
  if (!process.env.EXPO_PUBLIC_API_URL?.startsWith('https://')) {
    throw new Error(`EXPO_PUBLIC_API_URL must be an https:// address for the ${variant} app`);
  }
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const variant = readVariant();
  checkApiUrl(variant);
  const { name, id, scheme } = VARIANTS[variant];
  // Made by `eas init`; not a secret. Without it the app builds, but gets no updates.
  const projectId = process.env.EAS_PROJECT_ID;

  return {
    ...config,
    name,
    slug: 'celis',
    platforms: ['android', 'ios'],
    scheme,
    version: '0.1.0',
    orientation: 'portrait',
    userInterfaceStyle: 'light',
    icon: './assets/icon.png',
    android: {
      package: id,
      adaptiveIcon: { foregroundImage: './assets/icon-foreground.png', backgroundColor: '#005f87' },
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
      // Only HTTPS, which needs no export permit.
      config: { usesNonExemptEncryption: false },
    },
    plugins: ['expo-router', 'expo-secure-store', 'expo-localization', 'expo-image'],
    // An update only reaches apps with the same native code. So: raise `version` whenever a
    // native module or this file changes.
    runtimeVersion: { policy: 'appVersion' },
    updates: projectId
      ? { url: `https://u.expo.dev/${projectId}`, fallbackToCacheTimeout: 0 }
      : { enabled: false },
    extra: projectId ? { eas: { projectId } } : {},
  };
};
