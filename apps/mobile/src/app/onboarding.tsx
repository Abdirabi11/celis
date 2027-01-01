import { reloadAppAsync } from 'expo';
import { router } from 'expo-router';
import { useTranslations } from 'use-intl';

import { LANGUAGE_NAMES } from '@celis/i18n/app';
import { LOCALES } from '@celis/i18n/locales';

import { Button } from '../components/button';
import { CityOptions } from '../components/city-options';
import { Heading } from '../components/heading';
import { Options } from '../components/options';
import { Screen } from '../components/screen';
import { needsRestart } from '../i18n/locale';
import { useLocaleSwitch } from '../i18n/provider';
import { useCity, useHasChosenLanguage, useIsOnboarded } from '../lib/preferences';
import { getSessionStatus } from '../lib/session';

/** First start: the language, then the city. Signing in comes after, and can be skipped. */
export default function Onboarding() {
  const t = useTranslations();
  const { locale, setLocale } = useLocaleSwitch();
  const [hasChosenLanguage, setHasChosenLanguage] = useHasChosenLanguage();
  const [city, setCity] = useCity();
  const [, setIsOnboarded] = useIsOnboarded();

  if (!hasChosenLanguage) {
    return (
      <Screen>
        <Heading title={t('mobile.welcome')} text={t('mobile.chooseLanguage')} />
        <Options
          options={LOCALES.map((value) => ({ value, title: LANGUAGE_NAMES[value] }))}
          selected={locale}
          onSelect={setLocale}
        />
        <Button
          testID="continue"
          title={t('login.continue')}
          onPress={() => {
            setHasChosenLanguage(true);
            // Nothing can be lost yet, so turn the screens around without asking. If it fails,
            // the message below every screen offers it again.
            if (needsRestart(locale)) reloadAppAsync('Language direction').catch(() => undefined);
          }}
        />
      </Screen>
    );
  }
  return (
    <Screen>
      <Heading title={t('home.chooseCity')} text={t('mobile.cityText')} />
      <CityOptions selected={city} onSelect={setCity} />
      <Button
        testID="continue"
        title={t('login.continue')}
        onPress={() => {
          setIsOnboarded(true);
          // Home lies below the sign-in, so that skipping or going back leads there.
          router.replace('/');
          // Signed in already, by the link in an email.
          if (getSessionStatus() !== 'signedIn') router.push('/login?first=1');
        }}
      />
      <Button
        variant="plain"
        title={t('nav.language')}
        onPress={() => {
          setHasChosenLanguage(false);
        }}
      />
    </Screen>
  );
}
