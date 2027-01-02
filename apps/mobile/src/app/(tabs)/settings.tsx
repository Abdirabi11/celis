import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { LANGUAGE_NAMES } from '@celis/i18n/app';
import { isolate } from '@celis/i18n/locales';

import { Avatar } from '../../components/avatar';
import { Button } from '../../components/button';
import { Card } from '../../components/card';
import { Row } from '../../components/row';
import { Screen } from '../../components/screen';
import { Text } from '../../components/text';
import { useLocaleSwitch } from '../../i18n/provider';
import { signOut } from '../../lib/account';
import { APP_VERSION } from '../../lib/api';
import { useLowData } from '../../lib/low-data';
import { useCity } from '../../lib/preferences';
import { useSessionStatus } from '../../lib/session';
import { healthQuery, locationsQuery, meQuery } from '../../queries';
import { colors, space } from '../../theme';

function Account() {
  const t = useTranslations();
  const { data: me } = useQuery(meQuery());
  const name = me?.displayName ?? t('account.nameless');
  const identity = me?.identities.find(({ isPrimary }) => isPrimary) ?? me?.identities[0];
  return (
    <Card>
      <View style={styles.person}>
        <Avatar name={me?.displayName ?? ''} url={me?.avatarUrl ?? null} />
        <View style={styles.texts}>
          <Text size="lg" weight="semibold">
            {name}
          </Text>
          {identity ? <Text color="inkMuted">{isolate(identity.maskedValue, 'ltr')}</Text> : null}
        </View>
      </View>
      <Row
        testID="my-listings"
        title={t('mine.title')}
        onPress={() => {
          router.push('/my-listings');
        }}
      />
      <Row
        title={t('profile.title')}
        onPress={() => {
          router.push('/profile');
        }}
      />
    </Card>
  );
}

function SignInCard() {
  const t = useTranslations();
  return (
    <Card>
      <Text>{t('mobile.signInText')}</Text>
      <Button
        testID="sign-in"
        title={t('login.title')}
        onPress={() => {
          router.push('/login');
        }}
      />
    </Card>
  );
}

function CityRow() {
  const t = useTranslations('home');
  const { locale } = useLocaleSwitch();
  const [city] = useCity();
  const { data } = useQuery(locationsQuery(locale));
  const name = data?.regions
    .flatMap(({ cities }) => cities)
    .find(({ slug }) => slug === city)?.name;
  return (
    <Row
      testID="city"
      title={t('city')}
      value={name}
      onPress={() => {
        router.push('/city');
      }}
    />
  );
}

function LowDataSwitch() {
  const t = useTranslations('browse');
  const [isOn, setIsOn] = useLowData();
  return (
    <View style={styles.person}>
      <View style={styles.texts}>
        <Text>{t('lowData')}</Text>
        <Text size="sm" color="inkMuted">
          {t('lowDataHint')}
        </Text>
      </View>
      <Switch
        testID="low-data"
        accessibilityLabel={t('lowData')}
        value={isOn}
        onValueChange={setIsOn}
        trackColor={{ true: colors.primary, false: colors.lineStrong }}
        thumbColor={colors.surface}
      />
    </View>
  );
}

/** Tells a problem with the phone's internet from one with our server. */
function ServerStatus() {
  const t = useTranslations('mobile');
  const tCommon = useTranslations('common');
  const { isSuccess, isError, isFetching, refetch } = useQuery(healthQuery());
  return (
    <Card>
      <Text weight="semibold">{t('server')}</Text>
      <Text color={isSuccess ? 'success' : isError ? 'danger' : 'inkMuted'}>
        {isSuccess || isError ? t(isSuccess ? 'serverOk' : 'serverDown') : tCommon('loading')}
      </Text>
      <Button
        title={tCommon('retry')}
        variant="secondary"
        isLoading={isFetching}
        onPress={() => {
          void refetch();
        }}
      />
      <Text size="sm" color="inkMuted">
        {t('version', { version: APP_VERSION })}
      </Text>
    </Card>
  );
}

function EndOfAccount() {
  const t = useTranslations();
  const [isLeaving, setIsLeaving] = useState(false);
  return (
    <>
      <Button
        testID="sign-out"
        variant="secondary"
        title={t('account.logout')}
        isLoading={isLeaving}
        onPress={() => {
          setIsLeaving(true);
          void signOut();
        }}
      />
      <Button
        testID="delete-account"
        variant="plain"
        title={t('deletion.title')}
        onPress={() => {
          router.push('/delete-account');
        }}
      />
    </>
  );
}

export default function Settings() {
  const t = useTranslations();
  const { locale } = useLocaleSwitch();
  const isSignedIn = useSessionStatus() === 'signedIn';
  return (
    <Screen>
      {isSignedIn ? <Account /> : <SignInCard />}
      <Card>
        <Row
          testID="language"
          title={t('language.title')}
          value={LANGUAGE_NAMES[locale]}
          onPress={() => {
            router.push('/language');
          }}
        />
        <CityRow />
        <LowDataSwitch />
        <Row title={t('mobile.notifications')} value={t('mobile.soon')} />
        <Row
          title={t('nav.terms')}
          onPress={() => {
            router.push('/legal/terms');
          }}
        />
        <Row
          title={t('nav.privacy')}
          onPress={() => {
            router.push('/legal/privacy');
          }}
        />
      </Card>
      <ServerStatus />
      {isSignedIn && <EndOfAccount />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  person: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  texts: { flex: 1 },
});
