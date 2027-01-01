import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';

const KEY = 'celis.session';

export interface Tokens {
  accessToken: string;
  refreshToken: string;
}
/**
 * loading:   the phone's storage has not been read yet
 * signedOut: browsing without an account
 * signedIn
 * expired:   like signedOut, but not by the user's choice: a message offers to sign in again
 * suspended, banned: the API refuses this account. The tokens stay, to ask again later.
 */
export type SessionStatus =
  'loading' | 'signedOut' | 'signedIn' | 'expired' | 'suspended' | 'banned';

interface Session {
  status: SessionStatus;
  tokens: Tokens | null;
}

let session: Session = { status: 'loading', tokens: null };
let reading: Promise<void> | undefined;
const listeners = new Set<() => void>();

function change(status: SessionStatus, tokens: Tokens | null) {
  session = { status, tokens };
  for (const listener of listeners) listener();
}

function parse(saved: string | null): Tokens | null {
  if (!saved) return null;
  try {
    const { accessToken, refreshToken } = JSON.parse(saved) as Partial<Tokens>;
    return accessToken && refreshToken ? { accessToken, refreshToken } : null;
  } catch {
    return null;
  }
}

async function read() {
  const saved = parse(await SecureStore.getItemAsync(KEY));
  // Signing in or out while reading wins.
  if (session.status === 'loading') change(saved ? 'signedIn' : 'signedOut', saved);
}

export async function getTokens(): Promise<Tokens | null> {
  if (session.status === 'loading') {
    reading ??= read().finally(() => {
      reading = undefined;
    });
    await reading;
  }
  return session.tokens;
}

/** Resolves when both tokens are on the phone. Wait for it before using them. */
export async function saveTokens({ accessToken, refreshToken }: Tokens): Promise<void> {
  const tokens = { accessToken, refreshToken };
  change('signedIn', tokens);
  await SecureStore.setItemAsync(KEY, JSON.stringify(tokens));
}

export async function clearTokens(status: 'signedOut' | 'expired' = 'signedOut'): Promise<void> {
  change(status, null);
  await SecureStore.deleteItemAsync(KEY);
}

/** The API said that this account, number or phone is blocked. */
export function blockSession(status: 'suspended' | 'banned') {
  if (session.status !== status) change(status, session.tokens);
}

/** The API answered for this account again: the suspension is over. */
export function unblockSession() {
  if (isBlocked(session.status)) change(session.tokens ? 'signedIn' : 'signedOut', session.tokens);
}

export const isBlocked = (status: SessionStatus) => status === 'suspended' || status === 'banned';
/** Nobody is signed in, whatever the reason. */
export const isAnonymous = (status: SessionStatus) =>
  status === 'signedOut' || status === 'expired';

export const getSessionStatus = (): SessionStatus => session.status;

export function onSessionChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const useSessionStatus = () => useSyncExternalStore(onSessionChange, getSessionStatus);
