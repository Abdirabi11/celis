import { Platform } from 'react-native';

import type { Consent } from '@celis/contracts';
import type { Locale } from '@celis/i18n/locales';

import { api, APP_VERSION } from './api';
import { getDeviceId } from './device-id';
import { clearTokens, getSessionStatus, isBlocked, saveTokens, unblockSession } from './session';

/** Longest wait for the API when signing out. */
const LOGOUT_WAIT_MS = 3000;

/** What signs someone in: a code from an SMS, or the token of a link in an email. */
export type Proof = { phone: string; code: string } | { token: string };

/** Signs in and keeps the tokens. True: the account has no name yet. */
export async function signIn(proof: Proof, consent?: Consent): Promise<boolean> {
  const body = {
    deviceId: await getDeviceId(),
    platform: Platform.OS === 'ios' ? ('ios' as const) : ('android' as const),
    appVersion: APP_VERSION,
    ...(consent ? { consent } : {}),
  };
  const session =
    'token' in proof
      ? await api.request('POST /v1/auth/email/verify', {
          auth: false,
          body: { ...proof, ...body },
        })
      : await api.request('POST /v1/auth/otp/verify', { auth: false, body: { ...proof, ...body } });
  await saveTokens(session);
  return session.user.displayName === null;
}

/**
 * Works without internet too: this phone forgets the tokens in any case. The session at the API
 * then lives on until it ends by itself, but nobody has its tokens.
 */
export async function signOut(): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, LOGOUT_WAIT_MS);
  try {
    if (!isBlocked(getSessionStatus())) {
      await api.request('POST /v1/auth/logout', { signal: controller.signal });
    }
  } catch {
    // See above.
  } finally {
    clearTimeout(timer);
    await clearTokens();
  }
}

/** Is a blocked account free again? */
export async function checkBlocked(): Promise<void> {
  await api.request('GET /v1/me');
  unblockSession();
}

/** Language of SMS, emails and notifications. Not worth an error: the app itself has changed. */
export async function tellLanguage(locale: Locale): Promise<void> {
  if (getSessionStatus() !== 'signedIn') return;
  await api.request('PATCH /v1/me', { body: { locale } }).catch(() => undefined);
}

export async function deleteAccount(): Promise<void> {
  await api.request('DELETE /v1/me');
  await clearTokens();
}
