/** Checked at start, so that a wrong build fails at once and not at the first request. */
export function readApiUrl(value: string | undefined, isDevelopment: boolean): string {
  const url = value?.trim().replace(/\/+$/, '') ?? '';
  // React Native's URL accepts almost anything.
  if (!/^https?:\/\/[^\s/?#]+$/.test(url)) {
    throw new Error('EXPO_PUBLIC_API_URL must be an address like https://api.example.com');
  }
  if (!isDevelopment && !url.startsWith('https://')) {
    throw new Error('EXPO_PUBLIC_API_URL must start with https://');
  }
  return url;
}

// Written out in full: Expo replaces exactly this text while bundling.
export const API_URL = readApiUrl(process.env.EXPO_PUBLIC_API_URL, __DEV__);
