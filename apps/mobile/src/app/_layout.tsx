import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { Banners } from '../components/banners';
import { I18nProvider } from '../i18n/provider';
import { watchNetwork } from '../lib/network';
import { createQueryClient, forgetPrivateData, persistOptions, watchAppState } from '../lib/query';
import { getTokens } from '../lib/session';
import { colors } from '../theme';

watchNetwork();

function Screens() {
  const t = useTranslations();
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
        <Stack.Screen name="index" options={{ title: 'Celis' }} />
        <Stack.Screen name="settings" options={{ title: t('nav.language') }} />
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
        <Screens />
      </I18nProvider>
    </PersistQueryClientProvider>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: colors.background },
});
