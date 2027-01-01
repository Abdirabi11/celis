import { router } from 'expo-router';

/** New accounts are asked for a name; the others go back to where they came from. */
export function goOn(isNameless: boolean) {
  if (isNameless) router.replace('/profile?first=1');
  else goBack();
}

/** Opened by a link, there is nothing to go back to. */
export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}
