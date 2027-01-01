import { reloadAppAsync } from 'expo';
import { router, usePathname } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { needsRestart } from '../i18n/locale';
import { useLocaleSwitch } from '../i18n/provider';
import { useIsOnline } from '../lib/network';
import { useSessionStatus } from '../lib/session';
import { colors, space } from '../theme';

import { Button } from './button';
import { Text } from './text';

const SIGN_IN = new Set(['/login', '/email-link']);

function OfflineBanner() {
  const t = useTranslations('common');
  return (
    <View accessibilityRole="alert" style={styles.offline}>
      <Text size="sm" color="warningSoftText">
        {t('offline')}
      </Text>
    </View>
  );
}

/** Stays until the restart: until then Arabic text stands in a screen that faces the other way. */
function RestartBanner() {
  const t = useTranslations('mobile');
  const [hasFailed, setHasFailed] = useState(false);
  return (
    <View accessibilityRole="alert" style={styles.restart}>
      <Text weight="semibold">{t('restartTitle')}</Text>
      <Text size="sm">{t(hasFailed ? 'restartFailed' : 'restartText')}</Text>
      <Button
        title={t('restart')}
        onPress={() => {
          reloadAppAsync('Language direction').catch(() => {
            setHasFailed(true);
          });
        }}
      />
    </View>
  );
}

/** The session ended, not by choice. People may go on looking around without one. */
function ExpiredBanner() {
  const t = useTranslations('login');
  return (
    <View accessibilityRole="alert" style={styles.restart}>
      <Text size="sm">{t('expired')}</Text>
      <Button
        testID="sign-in-again"
        title={t('title')}
        onPress={() => {
          router.push('/login');
        }}
      />
    </View>
  );
}

/** Messages about the whole app, below every screen. */
export function Banners() {
  const { bottom } = useSafeAreaInsets();
  const { locale } = useLocaleSwitch();
  const isOffline = !useIsOnline();
  const isTurned = needsRestart(locale);
  const status = useSessionStatus();
  const path = usePathname();
  // Not while signing in: that is the answer to it.
  const isExpired = status === 'expired' && !SIGN_IN.has(path);
  if (!isOffline && !isTurned && !isExpired) return null;
  return (
    <View style={[styles.banners, { paddingBottom: bottom }]}>
      {isTurned && <RestartBanner />}
      {isExpired && <ExpiredBanner />}
      {isOffline && <OfflineBanner />}
    </View>
  );
}

const styles = StyleSheet.create({
  banners: { backgroundColor: colors.surface },
  offline: {
    paddingHorizontal: space(4),
    paddingVertical: space(2),
    backgroundColor: colors.warningSoft,
  },
  restart: {
    gap: space(2),
    padding: space(4),
    borderTopWidth: 1,
    borderColor: colors.line,
  },
});
