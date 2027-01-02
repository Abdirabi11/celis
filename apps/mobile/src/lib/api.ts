import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { ApiError, createClient, NetworkError } from '@celis/api-client';
import type { CelisClient } from '@celis/api-client';

import { API_URL } from '../env';

import { noteAnswer } from './connection';
import { getDeviceId } from './device-id';
import { blockSession, clearTokens, getTokens, saveTokens } from './session';

export const APP_VERSION = Constants.expoConfig?.version ?? '0.0.0';

/** Any request can be the first to hear that the account is blocked. */
function noticeBlocked(error: unknown) {
  if (!(error instanceof ApiError)) return;
  if (error.code === 'ACCOUNT_SUSPENDED') blockSession('suspended');
  if (error.code === 'ACCOUNT_BANNED') blockSession('banned');
}

/** Gets new tokens. Null: the session has ended and the user has to sign in again. */
async function refresh(): Promise<string | null> {
  const used = await getTokens();
  if (!used) return null;
  try {
    const session = await client.request('POST /v1/auth/refresh', {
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
    if (current?.refreshToken === used.refreshToken) await clearTokens('expired');
    return null;
  }
}

const client = createClient({
  baseUrl: API_URL,
  appVersion: `${Platform.OS}/${APP_VERSION}`,
  deviceId: getDeviceId,
  auth: {
    getAccessToken: async () => (await getTokens())?.accessToken,
    refresh,
  },
});

export const api: CelisClient = {
  request: async (operation, ...args) => {
    const start = Date.now();
    const noteSpeed = () => {
      if (operation.startsWith('GET ')) noteAnswer(Date.now() - start);
    };
    try {
      const answer = await client.request(operation, ...args);
      noteSpeed();
      return answer;
    } catch (error) {
      if (error instanceof NetworkError && error.reason === 'timeout') noteSpeed();
      noticeBlocked(error);
      throw error;
    }
  },
};
