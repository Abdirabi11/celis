import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';
import { I18nManager } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { Locale } from '@celis/i18n/locales';

import { I18nProvider } from '../i18n/provider';
import { createQueryClient } from '../lib/query';
import { storage } from '../lib/storage';

import type { ReactElement } from 'react';

const metrics = {
  frame: { x: 0, y: 0, width: 360, height: 640 },
  insets: { top: 24, bottom: 16, left: 0, right: 0 },
};

/** The way the screens face, as the phone decided at the last start. */
export function setDirection(direction: 'ltr' | 'rtl') {
  jest.spyOn(I18nManager, 'getConstants').mockReturnValue({
    isRTL: direction === 'rtl',
    doLeftAndRightSwapInRTL: true,
  });
}

/** Renders with everything around it that the app has. */
export function renderApp(element: ReactElement, locale: Locale = 'so') {
  storage.set('locale', locale);
  const client = createQueryClient();
  // Jest would wait for the timers that clean the cache.
  client.setDefaultOptions({ queries: { retry: false, gcTime: Infinity } });
  return render(
    <SafeAreaProvider initialMetrics={metrics}>
      <QueryClientProvider client={client}>
        <I18nProvider>{element}</I18nProvider>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

/** What the pictures of `Photo` are to load now; null for those that wait. */
export const photosOnScreen = (): unknown[] =>
  screen.root
    ?.queryAll((node) => node.props.recyclingKey !== undefined)
    .map((node) => node.props.source as unknown) ?? [];
