import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, Share, StyleSheet, View } from 'react-native';
import { useTranslations } from 'use-intl';

import type { Schemas } from '@celis/api-client';

import { Button } from '../components/button';
import { ErrorText } from '../components/heading';
import { Input } from '../components/input';
import { Options } from '../components/options';
import { Sheet } from '../components/sheet';
import { Text } from '../components/text';
import { useLocaleSwitch } from '../i18n/provider';
import { api } from '../lib/api';
import { PRIVATE } from '../lib/query';
import { useSessionStatus } from '../lib/session';
import { listingUrl } from '../lib/site';
import { useSubmit } from '../lib/use-submit';
import { listingQuery } from '../queries';
import { space } from '../theme';

type Listing = Schemas['ListingDetail'];
type Viewer = NonNullable<Listing['viewer']>;

/** Runs the task, or leads to the sign-in first. */
function useSignedIn() {
  const isSignedIn = useSessionStatus() === 'signedIn';
  return (task: () => void) => {
    if (isSignedIn) task();
    else router.push('/login');
  };
}

function useViewer(listing: Listing) {
  const client = useQueryClient();
  const { queryKey } = listingQuery(listing.id);
  return {
    client,
    change: (change: Partial<Viewer>) => {
      client.setQueryData(queryKey, (current) =>
        current?.viewer ? { ...current, viewer: { ...current.viewer, ...change } } : current,
      );
    },
  };
}

export function FavoriteButton({ listing }: { listing: Listing }) {
  const t = useTranslations('actions');
  const whenSignedIn = useSignedIn();
  const { submit, error } = useSubmit();
  const { client, change } = useViewer(listing);
  const isFavorite = listing.viewer?.isFavorite === true;
  const toggle = () => {
    submit(async () => {
      // Shown at once; taken back when the server says no.
      change({ isFavorite: !isFavorite });
      try {
        const path = { listingId: listing.id };
        await (isFavorite
          ? api.request('DELETE /v1/favorites/{listingId}', { path })
          : api.request('POST /v1/favorites/{listingId}', { path }));
      } catch (reason) {
        change({ isFavorite });
        throw reason;
      }
      void client.invalidateQueries({ queryKey: [PRIVATE, 'favorites'] });
    });
  };
  return (
    <View style={styles.action}>
      <Button
        testID="favorite"
        variant="secondary"
        icon={isFavorite ? 'heartFull' : 'heart'}
        title={t(isFavorite ? 'favorited' : 'favorite')}
        aria-pressed={isFavorite}
        onPress={() => {
          whenSignedIn(toggle);
        }}
      />
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

export function ShareButton({ listing }: { listing: Listing }) {
  const t = useTranslations('actions');
  const { locale } = useLocaleSwitch();
  const { title } = listing;
  return (
    <View style={styles.action}>
      <Button
        testID="share"
        variant="secondary"
        icon="share"
        title={t('share')}
        onPress={() => {
          const url = listingUrl(locale, listing);
          // Android only knows one text; iOS makes a preview from the address.
          const content = Platform.OS === 'ios' ? { url, title } : { message: `${title}\n${url}` };
          // Closing the sheet is no error.
          Share.share(content, { dialogTitle: title }).catch(() => undefined);
        }}
      />
    </View>
  );
}

const REASONS = [
  'prohibited',
  'scam',
  'wrong_category',
  'duplicate',
  'offensive',
  'sold',
  'other',
] as const satisfies readonly Schemas['CreateReportBody']['reason'][];

export function ReportButton({ listing }: { listing: Listing }) {
  const t = useTranslations('actions');
  const whenSignedIn = useSignedIn();
  const { submit, isPending, error, setError } = useSubmit();
  const [isOpen, setIsOpen] = useState(false);
  const [isDone, setIsDone] = useState(false);
  const [reason, setReason] = useState<(typeof REASONS)[number] | null>(null);
  const [isMissing, setIsMissing] = useState(false);
  const [details, setDetails] = useState('');
  if (isDone) return <Text accessibilityLiveRegion="polite">{t('reportDone')}</Text>;
  return (
    <>
      <Button
        testID="report"
        variant="plain"
        icon="flag"
        title={t('report')}
        onPress={() => {
          whenSignedIn(() => {
            setError(null);
            setIsOpen(true);
          });
        }}
      />
      {isOpen && (
        <Sheet
          title={t('reportTitle')}
          onClose={() => {
            setIsOpen(false);
          }}
          footer={
            <Button
              testID="send-report"
              title={t('reportSend')}
              isLoading={isPending}
              onPress={() => {
                setIsMissing(reason === null);
                if (reason === null) return;
                submit(async () => {
                  await api.request('POST /v1/reports', {
                    body: {
                      targetType: 'listing',
                      targetId: listing.id,
                      reason,
                      ...(details.trim() === '' ? {} : { details: details.trim() }),
                    },
                  });
                  setIsOpen(false);
                  setIsDone(true);
                });
              }}
            />
          }
        >
          <Options
            options={REASONS.map((value) => ({ value, title: t(`reasons.${value}`) }))}
            selected={reason}
            onSelect={setReason}
          />
          <Input
            label={t('reportDetails')}
            multiline
            maxLength={1000}
            value={details}
            onChangeText={setDetails}
            style={styles.details}
          />
          <ErrorText>{isMissing && reason === null ? t('reasonNeeded') : error}</ErrorText>
        </Sheet>
      )}
    </>
  );
}

/** Blocks the seller after a question, or takes it back. */
export function BlockButton({ listing }: { listing: Listing }) {
  const t = useTranslations('actions');
  const whenSignedIn = useSignedIn();
  const { submit, isPending, error } = useSubmit();
  const { client, change } = useViewer(listing);
  const [isAsking, setIsAsking] = useState(false);
  const isBlocked = listing.viewer?.hasBlockedSeller === true;
  const toggle = () => {
    submit(async () => {
      const path = { userId: listing.seller.id };
      await (isBlocked
        ? api.request('DELETE /v1/blocks/{userId}', { path })
        : api.request('POST /v1/blocks/{userId}', { path }));
      change({ hasBlockedSeller: !isBlocked });
      setIsAsking(false);
      // Other listings of the same seller.
      void client.invalidateQueries({ queryKey: [PRIVATE, 'listing'] });
    });
  };
  return (
    <>
      <Button
        testID="block"
        variant="plain"
        icon="ban"
        title={t(isBlocked ? 'unblock' : 'block')}
        isLoading={isPending && !isAsking}
        onPress={() => {
          whenSignedIn(() => {
            if (isBlocked) toggle();
            else setIsAsking(true);
          });
        }}
      />
      {!isAsking && <ErrorText>{error}</ErrorText>}
      {isAsking && (
        <Sheet
          title={t('blockTitle')}
          onClose={() => {
            setIsAsking(false);
          }}
          footer={
            <Button
              testID="confirm-block"
              variant="danger"
              title={t('block')}
              isLoading={isPending}
              onPress={toggle}
            />
          }
        >
          <Text>{t('blockText')}</Text>
          <ErrorText>{error}</ErrorText>
        </Sheet>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  action: { flex: 1, gap: space(1) },
  details: { minHeight: 88, textAlignVertical: 'top' },
});
