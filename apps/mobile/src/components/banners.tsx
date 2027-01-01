import { reloadAppAsync } from 'expo';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';

import { needsRestart } from '../i18n/locale';
import { useLocaleSwitch } from '../i18n/provider';
import { useIsOnline } from '../lib/network';
import { colors, space } from '../theme';

import { Button } from './button';
import { Text } from './text';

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

/** Messages about the whole app, below every screen. */
export function Banners() {
  const { bottom } = useSafeAreaInsets();
  const { locale } = useLocaleSwitch();
  const isOffline = !useIsOnline();
  const isTurned = needsRestart(locale);
  if (!isOffline && !isTurned) return null;
  return (
    <View style={[styles.banners, { paddingBottom: bottom }]}>
      {isTurned && <RestartBanner />}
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
