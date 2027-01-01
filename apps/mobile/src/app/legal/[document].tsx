import { Redirect, Stack, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';

import { LEGAL_VERSIONS } from '@celis/contracts/legal-versions';
import { LEGAL_DOCUMENTS } from '@celis/i18n/legal';
import { isolate } from '@celis/i18n/locales';

import { Screen } from '../../components/screen';
import { Text } from '../../components/text';
import { useLocaleSwitch } from '../../i18n/provider';
import { space } from '../../theme';

const VERSIONS = { terms: LEGAL_VERSIONS.termsVersion, privacy: LEGAL_VERSIONS.privacyVersion };

/**
 * Part of the app, not a web page: it opens without internet, and the phone need not start a
 * browser, which on a small phone can end the app in the middle of signing in.
 */
export default function Legal() {
  const t = useTranslations('legal');
  const { locale } = useLocaleSwitch();
  const { document: name } = useLocalSearchParams<{ document: string }>();
  if (name !== 'terms' && name !== 'privacy') return <Redirect href="/" />;
  const { title, sections } = LEGAL_DOCUMENTS[name][locale];
  return (
    <Screen>
      <Stack.Screen options={{ title }} />
      <Text weight="medium" color="danger">
        {t('draftNotice')}
      </Text>
      <Text size="sm" color="inkMuted">
        {t('version', { version: isolate(VERSIONS[name], 'ltr') })}
      </Text>
      {sections.map(({ heading, text }) => (
        <View key={heading} style={{ gap: space(1) }}>
          <Text weight="semibold" accessibilityRole="header">
            {heading}
          </Text>
          <Text>{text}</Text>
        </View>
      ))}
    </Screen>
  );
}
