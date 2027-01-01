import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { ApiError, createClient } from '@celis/api-client';

import { API_URL } from '../env';

import { getDeviceId } from './device-id';
import { clearTokens, getTokens, saveTokens } from './session';

export const APP_VERSION = Constants.expoConfig?.version ?? '0.0.0';

/** Gets new tokens. Null: the session has ended and the user has to sign in again. */
async function refresh(): Promise<string | null> {
  const used = await getTokens();
  if (!used) return null;
  try {
    const session = await api.request('POST /v1/auth/refresh', {
      auth: false,
      body: { refreshToken: used.refreshToken, deviceId: await getDeviceId() },
    });
    // Signed out, or in as someone else, in the meantime.
    const current = await getTokens();
    if (current?.refreshToken !== used.refreshToken) return current?.accessToken ?? null;
    // Before anything else: using a refresh token twice ends the session.
    await saveTokens(session);
    return session.accessToken;
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    const current = await getTokens();
    if (current?.refreshToken === used.refreshToken) await clearTokens();
    return null;
  }
}

export const api = createClient({
  baseUrl: API_URL,
  appVersion: `${Platform.OS}/${APP_VERSION}`,
  deviceId: getDeviceId,
  auth: {
    getAccessToken: async () => (await getTokens())?.accessToken,
    refresh,
  },
});
