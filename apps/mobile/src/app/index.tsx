import { Link, Redirect, Stack } from 'expo-router';
import { Pressable } from 'react-native';
import { useTranslations } from 'use-intl';

import { Feed } from '../components/feed';
import { Screen } from '../components/screen';
import { Text } from '../components/text';
import { useCity, useIsOnboarded } from '../lib/preferences';

export default function Home() {
  const t = useTranslations('nav');
  const [city] = useCity();
  const [isOnboarded] = useIsOnboarded();
  if (!isOnboarded) return <Redirect href="/onboarding" />;
  return (
    <Screen isScrollable={false}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Link href="/settings" asChild>
              <Pressable testID="account" accessibilityRole="button" hitSlop={12}>
                <Text weight="medium" color="primary">
                  {t('account')}
                </Text>
              </Pressable>
            </Link>
          ),
        }}
      />
      <Feed city={city} />
    </Screen>
  );
}
