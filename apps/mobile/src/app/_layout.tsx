import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { Banners } from '../components/banners';
import { Blocked } from '../components/blocked';
import { I18nProvider } from '../i18n/provider';
import { watchCellular } from '../lib/cellular';
import { watchFrames } from '../lib/frame-meter';
import { watchNetwork } from '../lib/network';
import { createQueryClient, forgetPrivateData, persistOptions, watchAppState } from '../lib/query';
import { getTokens, useSessionStatus } from '../lib/session';
import { SellingRunner } from '../selling/runner';
import { colors } from '../theme';

watchNetwork();
watchCellular();
// Written out in full: Expo replaces exactly this text while bundling.
if (process.env.EXPO_PUBLIC_MEASURE === '1') watchFrames();

/** Opened by a link to a listing, "back" leads to the home screen and not out of the app. */
export const unstable_settings = { initialRouteName: '(tabs)' };

function Screens() {
  const t = useTranslations();
  const { top } = useSafeAreaInsets();
  const status = useSessionStatus();
  if (status === 'suspended' || status === 'banned') {
    return (
      <View style={[styles.app, { paddingTop: top }]}>
        <Blocked status={status} />
        <Banners />
      </View>
    );
  }
  return (
    <View style={styles.app}>
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.primary,
          headerTitleStyle: { color: colors.ink },
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ title: t('common.home'), headerShown: false }} />
        {/* The price and title are right below: a title would only repeat them. */}
        <Stack.Screen name="listing/[id]" options={{ title: '' }} />
        <Stack.Screen name="sell/[id]" options={{ title: t('sell.editTitle') }} />
        <Stack.Screen name="my-listings" options={{ title: t('mine.title') }} />
        <Stack.Screen name="onboarding" options={{ title: 'Celis' }} />
        <Stack.Screen name="login" options={{ title: t('login.title') }} />
        <Stack.Screen name="email-link" options={{ title: t('login.title') }} />
        <Stack.Screen name="profile" options={{ title: t('profile.title') }} />
        <Stack.Screen name="language" options={{ title: t('language.title') }} />
        <Stack.Screen name="city" options={{ title: t('home.city') }} />
        <Stack.Screen name="delete-account" options={{ title: t('deletion.title') }} />
        <Stack.Screen name="+not-found" options={{ title: t('errors.notFoundTitle') }} />
      </Stack>
      <Banners />
    </View>
  );
}

export default function RootLayout() {
  const [client] = useState(createQueryClient);

  useEffect(() => {
    const stopWatching = watchAppState();
    const stopForgetting = forgetPrivateData(client);
    // An unreadable session is tried again with the first request that needs it.
    getTokens().catch(() => undefined);
    return () => {
      stopWatching();
      stopForgetting();
    };
  }, [client]);

  return (
    <PersistQueryClientProvider
      client={client}
      persistOptions={persistOptions}
      // The copy on the phone may hold lists of someone who has signed out since.
      onSuccess={() => {
        forgetPrivateData(client)();
      }}
    >
      <I18nProvider>
        <SellingRunner />
        <Screens />
      </I18nProvider>
    </PersistQueryClientProvider>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: colors.background },
});
