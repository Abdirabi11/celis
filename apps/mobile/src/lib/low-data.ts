import { useMMKVBoolean } from 'react-native-mmkv';

import { useIsSlow } from './connection';
import { storage } from './storage';

const KEY = 'low-data';

/** Photos load only when tapped (blueprint §1.4). */
export function useLowData(): [isOn: boolean, setIsOn: (isOn: boolean) => void] {
  const [isOn = false, setIsOn] = useMMKVBoolean(KEY, storage);
  return [isOn, setIsOn];
}

/** Offers it once, on a slow connection. The answer counts for good: the switch is in the settings. */
export function useLowDataOffer() {
  const isSlow = useIsSlow();
  const [isOn, setIsOn] = useLowData();
  const [wasAsked = false, setWasAsked] = useMMKVBoolean('low-data-asked', storage);
  return {
    isOffered: isSlow && !isOn && !wasAsked,
    answer: (wantsIt: boolean) => {
      setWasAsked(true);
      setIsOn(wantsIt);
    },
  };
}

/** Photos that were tapped, until the app closes: lists reuse their rows and would forget it. */
const shown = new Set<string>();
export const wasShown = (url: string) => shown.has(url);
export const markShown = (url: string) => {
  shown.add(url);
};

/** Outside of screens. */
export const isLowDataOn = (): boolean => storage.getBoolean(KEY) === true;
export function onLowDataChange(listener: () => void): () => void {
  const subscription = storage.addOnValueChangedListener((key) => {
    if (key === KEY) listener();
  });
  return () => {
    subscription.remove();
  };
}
