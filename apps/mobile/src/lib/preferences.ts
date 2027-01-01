import { useMMKVBoolean, useMMKVString } from 'react-native-mmkv';

import { storage } from './storage';

/** Where Celis starts. */
export const LAUNCH_CITY = 'mogadishu';

/** Slug of the city whose listings come first. */
export function useCity(): [city: string, setCity: (slug: string) => void] {
  const [city = LAUNCH_CITY, setCity] = useMMKVString('city', storage);
  return [city, setCity];
}

/** Language and city have been chosen. */
export function useIsOnboarded(): [isOnboarded: boolean, setIsOnboarded: (value: boolean) => void] {
  const [isOnboarded = false, setIsOnboarded] = useMMKVBoolean('onboarded', storage);
  return [isOnboarded, setIsOnboarded];
}

/** Kept, because choosing Arabic restarts the app in the middle of the onboarding. */
export function useHasChosenLanguage(): [hasChosen: boolean, setHasChosen: (v: boolean) => void] {
  const [hasChosen = false, setHasChosen] = useMMKVBoolean('language-chosen', storage);
  return [hasChosen, setHasChosen];
}
