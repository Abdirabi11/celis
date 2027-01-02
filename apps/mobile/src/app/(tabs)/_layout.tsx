import { Tabs } from 'expo-router/js-tabs';
import { useTranslations } from 'use-intl';

import { Icon } from '../../components/icon';
import { useSellBadge } from '../../selling/badge';
import { colors, textStyle } from '../../theme';

import type { IconName } from '../../components/icon';

const icon = (name: IconName) =>
  function TabIcon({ focused }: { focused: boolean }) {
    return <Icon name={name} color={focused ? 'primary' : 'inkMuted'} />;
  };
const ICONS = {
  home: icon('home'),
  search: icon('search'),
  post: icon('plus'),
  favorites: icon('heart'),
  settings: icon('person'),
};

export default function TabsLayout() {
  const t = useTranslations();
  const badge = useSellBadge();
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface },
        headerTitleStyle: { color: colors.ink },
        sceneStyle: { backgroundColor: colors.background },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.inkMuted,
        tabBarLabelStyle: textStyle('xs', 'medium'),
        tabBarStyle: { backgroundColor: colors.surface, borderColor: colors.line },
        tabBarHideOnKeyboard: true,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('nav.home'),
          headerShown: false,
          tabBarIcon: ICONS.home,
          tabBarButtonTestID: 'tab-home',
        }}
      />
      <Tabs.Screen
        name="search"
        options={{
          title: t('nav.search'),
          headerShown: false,
          tabBarIcon: ICONS.search,
          tabBarButtonTestID: 'tab-search',
        }}
      />
      <Tabs.Screen
        name="post"
        options={{
          title: t('nav.post'),
          tabBarIcon: ICONS.post,
          tabBarButtonTestID: 'tab-post',
          ...(badge === undefined ? {} : { tabBarBadge: badge }),
        }}
      />
      <Tabs.Screen
        name="favorites"
        options={{
          title: t('mobile.saved'),
          tabBarIcon: ICONS.favorites,
          tabBarButtonTestID: 'tab-favorites',
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: t('nav.account'),
          tabBarIcon: ICONS.settings,
          tabBarButtonTestID: 'account',
        }}
      />
    </Tabs>
  );
}
