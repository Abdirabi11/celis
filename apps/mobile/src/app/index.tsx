import { Link, Stack } from 'expo-router';
import { Pressable } from 'react-native';
import { useTranslations } from 'use-intl';

import { Feed } from '../components/feed';
import { Screen } from '../components/screen';
import { Text } from '../components/text';

/** The launch city. Choosing another one comes with the browse screens. */
const CITY = 'mogadishu';

export default function Home() {
  const t = useTranslations('nav');
  return (
    <Screen isScrollable={false}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Link href="/settings" asChild>
              <Pressable accessibilityRole="button" hitSlop={12}>
                <Text weight="medium" color="primary">
                  {t('language')}
                </Text>
              </Pressable>
            </Link>
          ),
        }}
      />
      <Feed city={CITY} />
    </Screen>
  );
}
