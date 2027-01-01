import { onlineManager } from '@tanstack/react-query';
import { addNetworkStateListener, getNetworkStateAsync } from 'expo-network';
import { useSyncExternalStore } from 'react';

import type { NetworkState } from 'expo-network';

/** Only a clear "no" counts: some phones cannot tell, and then we simply try. */
export const isOnline = ({ isConnected, isInternetReachable }: NetworkState) =>
  isConnected !== false && isInternetReachable !== false;

/** Requests wait while the phone is offline, and start by themselves when it is back. */
export function watchNetwork() {
  onlineManager.setEventListener((setOnline) => {
    let hasChanged = false;
    const subscription = addNetworkStateListener((state) => {
      hasChanged = true;
      setOnline(isOnline(state));
    });
    getNetworkStateAsync().then(
      (state) => {
        if (!hasChanged) setOnline(isOnline(state));
      },
      () => undefined, // Unknown: stay with "online".
    );
    return () => {
      subscription.remove();
    };
  });
}

export const useIsOnline = () =>
  useSyncExternalStore(
    (listener) => onlineManager.subscribe(listener),
    () => onlineManager.isOnline(),
  );
