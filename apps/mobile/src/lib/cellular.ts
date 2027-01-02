import { addNetworkStateListener, getNetworkStateAsync, NetworkStateType } from 'expo-network';

import type { NetworkState } from 'expo-network';

/** null: the phone has not said yet. */
let isOnCellular: boolean | null = null;
const listeners = new Set<() => void>();

const note = (type: NetworkState['type']) => {
  const isNow = type === NetworkStateType.CELLULAR;
  if (isNow === isOnCellular) return;
  isOnCellular = isNow;
  for (const listener of listeners) listener();
};

/** Mobile data, which people pay for by the megabyte. Only a clear "yes" counts. */
export const isCellular = (): boolean => isOnCellular === true;
export const isNetworkKnown = (): boolean => isOnCellular !== null;

export function onCellularChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function watchCellular(): () => void {
  let hasChanged = false;
  const subscription = addNetworkStateListener(({ type }) => {
    hasChanged = true;
    note(type);
  });
  const first = (type: NetworkState['type']) => {
    if (!hasChanged) note(type);
  };
  getNetworkStateAsync().then(
    ({ type }) => {
      first(type);
    },
    () => {
      first(NetworkStateType.UNKNOWN);
    },
  );
  return () => {
    subscription.remove();
  };
}
