import { randomUUID } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

const KEY = 'celis.device-id';

let pending: Promise<string> | undefined;

async function readOrCreate(): Promise<string> {
  const saved = await SecureStore.getItemAsync(KEY);
  if (saved) return saved;
  const created = randomUUID();
  await SecureStore.setItemAsync(KEY, created);
  return created;
}

/**
 * A UUID made once per installation. Sessions belong to it, so a failed read is an error and
 * never a reason for a new one: that would sign the user out.
 */
export function getDeviceId(): Promise<string> {
  pending ??= readOrCreate().catch((error: unknown) => {
    pending = undefined;
    throw error;
  });
  return pending;
}
