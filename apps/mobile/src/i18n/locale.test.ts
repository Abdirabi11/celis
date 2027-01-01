import { getLocales } from 'expo-localization';
import { I18nManager } from 'react-native';

import { storage } from '../lib/storage';
import { setDirection } from '../test/render';

import { needsRestart, readLocale, saveLocale } from './locale';

const phoneSpeaks = (...codes: string[]) => {
  jest
    .mocked(getLocales)
    .mockReturnValue(
      codes.map((languageCode) => ({ languageCode })) as ReturnType<typeof getLocales>,
    );
};

beforeEach(() => {
  storage.clearAll();
});

test('starts in the first language of the phone that we have, otherwise in Somali', () => {
  phoneSpeaks('sw', 'ar', 'en');
  expect(readLocale()).toBe('ar');
  phoneSpeaks('sw');
  expect(readLocale()).toBe('so');
});

test('remembers the choice and turns the screens for the next start', () => {
  const force = jest.spyOn(I18nManager, 'forceRTL');
  const allow = jest.spyOn(I18nManager, 'allowRTL');
  phoneSpeaks('en');

  saveLocale('ar');
  expect(readLocale()).toBe('ar');
  expect(force).toHaveBeenLastCalledWith(true);

  // On a phone in Arabic, Somali still has to face the other way.
  saveLocale('so');
  expect(force).toHaveBeenLastCalledWith(false);
  expect(allow).toHaveBeenLastCalledWith(false);
});

test('needs a restart only while the direction is wrong', () => {
  setDirection('ltr');
  expect(needsRestart('ar')).toBe(true);
  expect(needsRestart('en')).toBe(false);
  setDirection('rtl');
  expect(needsRestart('ar')).toBe(false);
  expect(needsRestart('so')).toBe(true);
});
