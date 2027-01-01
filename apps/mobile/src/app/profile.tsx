import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslations } from 'use-intl';

import { Avatar } from '../components/avatar';
import { Button } from '../components/button';
import { Heading } from '../components/heading';
import { Input } from '../components/input';
import { Screen } from '../components/screen';
import { Text } from '../components/text';
import { useLocaleSwitch } from '../i18n/provider';
import { api } from '../lib/api';
import { useCity } from '../lib/preferences';
import { useSubmit } from '../lib/use-submit';
import { goBack } from '../login/after-sign-in';
import { locationsQuery, meQuery } from '../queries';

/** As in DisplayNameSchema of the API, which also refuses some words. */
const isName = (name: string) => name.length >= 2 && name.length <= 40 && /\p{L}/u.test(name);

/** The name that buyers and sellers see: after the first sign-in, and later from the settings. */
export default function Profile() {
  const t = useTranslations();
  const { first } = useLocalSearchParams<{ first?: string }>();
  const { locale } = useLocaleSwitch();
  const client = useQueryClient();
  const { data: me } = useQuery(meQuery());
  const { data: locations } = useQuery(locationsQuery(locale));
  const [city] = useCity();
  const [typed, setTyped] = useState<string | null>(null);
  const [isInvalid, setIsInvalid] = useState(false);
  const { submit, isPending, error } = useSubmit();
  const name = typed ?? me?.displayName ?? '';

  const save = () => {
    const displayName = name.replace(/\s+/g, ' ').trim();
    setIsInvalid(!isName(displayName));
    if (!isName(displayName)) return;
    const cityId = locations?.regions
      .flatMap((region) => region.cities)
      .find(({ slug }) => slug === city)?.id;
    submit(async () => {
      const saved = await api.request('PATCH /v1/me', {
        // The city chosen before there was an account.
        body: { displayName, ...(first && cityId ? { defaultCityId: cityId } : {}) },
      });
      client.setQueryData(meQuery().queryKey, saved);
      goBack();
    });
  };
  return (
    <Screen>
      <Heading title={t('mobile.nameTitle')} text={t('mobile.nameText')} />
      <Avatar name={name} url={me?.avatarUrl ?? null} />
      <Text size="sm" color="inkMuted">
        {t('mobile.photoSoon')}
      </Text>
      <Input
        testID="name"
        label={t('profile.name')}
        hint={t('profile.nameHint')}
        error={isInvalid ? t('mobile.nameInvalid') : error}
        value={name}
        onChangeText={(text) => {
          setTyped(text);
          setIsInvalid(false);
        }}
        maxLength={40}
        autoComplete="name"
        textContentType="name"
        returnKeyType="done"
        onSubmitEditing={save}
      />
      <Button testID="save" title={t('common.save')} isLoading={isPending} onPress={save} />
      {first ? (
        <Button testID="later" variant="plain" title={t('mobile.later')} onPress={goBack} />
      ) : null}
    </Screen>
  );
}
