import { ScrollView, StyleSheet, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { isolate } from '@celis/i18n/locales';
import { attributeText, parsePrice } from '@celis/selling/form';
import type { Step } from '@celis/selling/machine';

import { Button } from '../components/button';
import { Card } from '../components/card';
import { ErrorText } from '../components/heading';
import { Note } from '../components/note';
import { Text } from '../components/text';
import { formatPrice } from '../lib/price';
import { radii, space } from '../theme';

import { useProblem, useSelling } from './context';
import { PhotoPicture } from './photo-picture';

import type { ReactNode } from 'react';

const joined = (texts: (string | undefined | false)[]) => texts.filter(Boolean).join(' · ');

/** Everything once more, as buyers will see it. Each part can be changed. */
export function ReviewStep({ isLocked }: { isLocked: boolean }) {
  const t = useTranslations('sell');
  const all = useTranslations();
  const { state, catalog } = useSelling();
  const { form, photos, saved, mode } = state;
  const path = catalog.pathTo(form.categoryId);
  const city = catalog.cities.find(({ id }) => id === form.cityId);
  const district = city?.districts.find(({ id }) => id === form.districtId);
  const price = form.isFree ? all('browse.free') : formatPrice(parsePrice(form.price) ?? 0);
  const attributes = (path.at(-1)?.attributes ?? []).flatMap((attribute) => {
    const text = attributeText(attribute, form, { yes: t('yes'), no: t('no') });
    return text === '' ? [] : [{ key: attribute.key, label: attribute.label, text }];
  });
  return (
    <>
      <Part step="photos" isLocked={isLocked}>
        <ScrollView horizontal contentContainerStyle={styles.photos}>
          {photos.map((photo, i) => (
            <PhotoPicture
              key={photo.id}
              photo={photo}
              label={t('photo', { number: i + 1 })}
              style={styles.photo}
            />
          ))}
        </ScrollView>
      </Part>
      <Part step="category" isLocked={isLocked}>
        <Text>{path.map(({ name }) => name).join(' › ')}</Text>
        {mode === 'edit' && saved?.categoryId !== form.categoryId && (
          <Note tone="warning">
            <Text size="sm">{t('categoryWarning')}</Text>
          </Note>
        )}
      </Part>
      <Part step="details" isLocked={isLocked}>
        <Text weight="semibold">{form.title}</Text>
        {attributes.map(({ key, label, text }) => (
          <Text key={key} size="sm">
            {label}: {isolate(text, 'auto')}
          </Text>
        ))}
        <Text size="sm" numberOfLines={4}>
          {form.description}
        </Text>
      </Part>
      <Part step="price" isLocked={isLocked}>
        <Text weight="bold" size="lg">
          {joined([isolate(price, 'auto'), !form.isFree && form.isNegotiable && t('negotiable')])}
        </Text>
        {form.condition !== '' && <Text>{all(`conditions.${form.condition}`)}</Text>}
      </Part>
      <Part step="location" isLocked={isLocked}>
        <Text>
          {joined([district?.name, city?.name, form.showsLandmark && form.landmark.trim()])}
        </Text>
      </Part>
      <Part step="contact" isLocked={isLocked}>
        <Text>{joined([form.call && t('call'), form.whatsapp && t('whatsapp')])}</Text>
      </Part>
      {mode === 'edit' && (
        <Text size="sm" color="inkMuted">
          {t('editHint')}
        </Text>
      )}
    </>
  );
}

function Part({
  step,
  isLocked,
  children,
}: {
  step: Exclude<Step, 'review'>;
  isLocked: boolean;
  children: ReactNode;
}) {
  const t = useTranslations('sell');
  const { controller } = useSelling().draft;
  const problem = useProblem(step === 'details' ? 'title' : step === 'location' ? 'city' : step);
  const name = t(`steps.${step}`);
  return (
    <Card>
      <View style={styles.head}>
        <Text weight="semibold" accessibilityRole="header" style={styles.name}>
          {name}
        </Text>
        {!isLocked && (
          <Button
            testID={`change-${step}`}
            variant="secondary"
            title={t('change')}
            accessibilityLabel={t('changeStep', { name })}
            onPress={() => {
              controller.dispatch({ type: 'opened', step });
            }}
          />
        )}
      </View>
      {children}
      <ErrorText>{problem}</ErrorText>
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  name: { flex: 1 },
  photos: { gap: space(2) },
  photo: { width: 80, height: 80, borderRadius: radii.md },
});
