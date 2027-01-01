import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';

const KEY = 'celis.session';

export interface Tokens {
  accessToken: string;
  refreshToken: string;
}
export type SessionStatus = 'loading' | 'signedIn' | 'signedOut';

/** `undefined`: not read from the phone yet. */
let tokens: Tokens | null | undefined;
let reading: Promise<void> | undefined;
const listeners = new Set<() => void>();

function change(next: Tokens | null) {
  tokens = next;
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
  if (tokens === undefined) change(saved);
}

export async function getTokens(): Promise<Tokens | null> {
  if (tokens === undefined) {
    reading ??= read().finally(() => {
      reading = undefined;
    });
    await reading;
  }
  return tokens ?? null;
}

/** Resolves when both tokens are on the phone. Wait for it before using them. */
export async function saveTokens({ accessToken, refreshToken }: Tokens): Promise<void> {
  const next = { accessToken, refreshToken };
  change(next);
  await SecureStore.setItemAsync(KEY, JSON.stringify(next));
}

export async function clearTokens(): Promise<void> {
  change(null);
  await SecureStore.deleteItemAsync(KEY);
}

export const getSessionStatus = (): SessionStatus =>
  tokens === undefined ? 'loading' : tokens ? 'signedIn' : 'signedOut';

export function onSessionChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const useSessionStatus = () => useSyncExternalStore(onSessionChange, getSessionStatus);
