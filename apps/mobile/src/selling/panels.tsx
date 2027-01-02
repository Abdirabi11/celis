import { router } from 'expo-router';
import { useState, useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslations } from 'use-intl';

import { Button } from '../components/button';
import { ErrorText } from '../components/heading';
import { Note } from '../components/note';
import { Sheet } from '../components/sheet';
import { Text } from '../components/text';
import { space } from '../theme';

import { useSelling } from './context';

/** In low-data mode: may so many photos leave on mobile data? */
export function DataQuestion() {
  const t = useTranslations('mobile');
  const { guard } = useSelling().draft;
  const state = useSyncExternalStore(guard.subscribe, guard.getState);
  if (state.status === 'nothing') return null;
  const size = (state.bytes / 1_000_000).toFixed(1);
  const isAsking = state.status === 'asking';
  return (
    <Note tone="warning" testID="data-question">
      {isAsking && <Text weight="semibold">{t('dataTitle')}</Text>}
      <Text accessibilityLiveRegion="polite">
        {t(isAsking ? 'dataText' : 'dataWaiting', { size })}
      </Text>
      <View style={styles.buttons}>
        <Button
          testID="send-on-data"
          title={t('dataSend')}
          onPress={() => {
            guard.allow();
          }}
        />
        {isAsking && (
          <Button
            testID="wait-for-wifi"
            variant="secondary"
            title={t('dataWait')}
            onPress={() => {
              guard.waitForWifi();
            }}
          />
        )}
      </View>
    </Note>
  );
}

/** The seller has tapped "publish": what we wait for, and a way out. */
export function Progress() {
  const t = useTranslations('sell');
  const tMobile = useTranslations('mobile');
  const { draft, state } = useSelling();
  const { publishing, photos } = state;
  const isWaiting = publishing.status === 'waiting';
  const ready = photos.filter(({ status }) => status === 'ready').length;
  return (
    <Note testID="publishing">
      <Text weight="semibold" accessibilityLiveRegion="polite">
        {!isWaiting
          ? t('sending')
          : publishing.reason === 'photos'
            ? t('waitingPhotos', { ready, count: photos.length })
            : t('waitingNetwork')}
      </Text>
      {isWaiting && (
        <>
          <Text size="sm">{tMobile('goesOn')}</Text>
          <View style={styles.buttons}>
            <Button testID="try-now" title={t('tryNow')} onPress={draft.controller.wake} />
            <Button
              testID="keep-editing"
              variant="plain"
              title={t('keepEditing')}
              onPress={() => {
                draft.controller.dispatch({ type: 'publishCancelled' });
              }}
            />
          </View>
        </>
      )}
    </Note>
  );
}

/** The API said no, and not because of a field. */
export function Refusal({ code, existingListingId }: { code: string; existingListingId?: string }) {
  const t = useTranslations('sell');
  const key = `refusals.${code}` as Parameters<typeof t.has>[0];
  return (
    <Note tone="danger" testID="refusal">
      <ErrorText>{t(t.has(key) ? key : 'refusals.fallback')}</ErrorText>
      {existingListingId && (
        <Button
          variant="secondary"
          title={t('renewInstead')}
          onPress={() => {
            router.push(`/my-listings?listing=${existingListingId}`);
          }}
        />
      )}
    </Note>
  );
}

export function KeptDraft({ onDiscarded }: { onDiscarded: () => void }) {
  const t = useTranslations('sell');
  const { controller } = useSelling().draft;
  const [isAsking, setIsAsking] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const discard = () => {
    setIsPending(true);
    controller.discard().then(onDiscarded, () => {
      setHasFailed(true);
      setIsPending(false);
    });
  };
  return (
    <Note>
      <Text>{t('resumed')}</Text>
      <Button
        testID="start-over"
        variant="secondary"
        title={t('startOver')}
        onPress={() => {
          setIsAsking(true);
        }}
      />
      {isAsking && (
        <Sheet
          title={t('startOverTitle')}
          onClose={() => {
            setIsAsking(false);
          }}
        >
          <Text>{t('startOverText')}</Text>
          <ErrorText>{hasFailed ? t('photoErrors.failed') : undefined}</ErrorText>
          <Button
            testID="confirm-start-over"
            variant="danger"
            title={t('startOver')}
            isLoading={isPending}
            onPress={discard}
          />
        </Sheet>
      )}
    </Note>
  );
}

const styles = StyleSheet.create({
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
});
