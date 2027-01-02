import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslations } from 'use-intl';

import type { ResponseOf } from '@celis/api-client';
import type { ModerationReasonCode } from '@celis/contracts';
import { LISTING_RULES } from '@celis/contracts/listings';
import { moderationReasonText } from '@celis/i18n/moderation';
import { allowedActions } from '@celis/selling/mine';

import { Button } from '../components/button';
import { Card } from '../components/card';
import { ErrorText } from '../components/heading';
import { Note } from '../components/note';
import { Sheet } from '../components/sheet';
import { Text } from '../components/text';
import { useLocaleSwitch } from '../i18n/provider';
import { api } from '../lib/api';
import { formatPrice } from '../lib/price';
import { errorCode } from '../lib/use-submit';
import { refreshOwnListings } from '../queries';
import { colors, radii, space } from '../theme';

import { getSellingHost } from './runner';
import { useDay } from './use-day';

type Listing = ResponseOf<'GET /v1/me/listings'>['listings'][number];

export function OwnListing({ listing }: { listing: Listing }) {
  const t = useTranslations('mine');
  const browse = useTranslations('browse');
  const { locale } = useLocaleSwitch();
  const { id, title, status, owner, photos } = listing;
  const when = useWhen(listing);
  const isPublic = status === 'active' || status === 'sold' || status === 'expired';
  const reason = (owner?.rejectionReason ?? 'other') as ModerationReasonCode;
  return (
    <Card testID={`own-${status}`}>
      <Pressable
        accessibilityRole={status === 'draft' ? 'text' : 'link'}
        disabled={status === 'draft'}
        onPress={() => {
          router.push(`/listing/${id}`);
        }}
        style={styles.head}
      >
        <Image
          source={photos[0]?.variants.thumb.url ?? null}
          recyclingKey={id}
          contentFit="cover"
          style={styles.cover}
        />
        <View style={styles.texts}>
          <Text weight="semibold">{title}</Text>
          <Text weight="bold">
            {listing.isFree ? browse('free') : formatPrice(listing.priceMinor)}
          </Text>
          <Text size="sm" color="inkMuted">
            {when}
          </Text>
          {isPublic && (
            <Text size="sm" color="inkMuted">
              {t('views', { count: listing.viewCount })}
            </Text>
          )}
        </View>
      </Pressable>
      {status === 'rejected' && (
        <Note tone="danger">
          <Text size="sm" color="danger">
            {moderationReasonText(reason, locale)}
          </Text>
        </Note>
      )}
      <Actions listing={listing} />
    </Card>
  );
}

function useWhen({ status, soldAt, owner, updatedAt }: Listing): string {
  const t = useTranslations('mine');
  const day = useDay();
  if (status === 'sold' && soldAt) return t('soldOn', { date: day(new Date(soldAt)) });
  if ((status === 'active' || status === 'expired') && owner?.expiresAt) {
    return t(status === 'active' ? 'expires' : 'expired', {
      date: day(new Date(owner.expiresAt)),
    });
  }
  return t('changedOn', { date: day(new Date(updatedAt)) });
}

const REQUESTS = {
  'mark-sold': 'POST /v1/listings/{id}/mark-sold',
  renew: 'POST /v1/listings/{id}/renew',
  bump: 'POST /v1/listings/{id}/bump',
  delete: 'DELETE /v1/listings/{id}',
} as const;
type Action = keyof typeof REQUESTS;

function useAction(id: string) {
  const client = useQueryClient();
  const refusal = useRefusal();
  const [running, setRunning] = useState<Action | null>(null);
  const [error, setError] = useState<string>();
  const run = async (action: Action): Promise<boolean> => {
    setRunning(action);
    setError(undefined);
    try {
      await api.request(REQUESTS[action], { path: { id } });
      // Or "new listing" would bring it back.
      if (action === 'delete') getSellingHost()?.forget(id);
      return true;
    } catch (reason) {
      setError(refusal(errorCode(reason)));
      return false;
    } finally {
      setRunning(null);
      // After an error too: the listing may be something else by now.
      void refreshOwnListings(client);
    }
  };
  return { run, running, error };
}

/** What the seller can do with a listing. What is not possible yet says when. */
function Actions({ listing }: { listing: Listing }) {
  const t = useTranslations('mine');
  const day = useDay();
  const { id } = listing;
  const { edit, markSold, renew, bump } = allowedActions(listing, LISTING_RULES.remindDaysBefore);
  const { run, running, error } = useAction(id);
  const [asking, setAsking] = useState<'mark-sold' | 'delete' | null>(null);
  const isBusy = running !== null;
  const ask = (action: 'mark-sold' | 'delete') => () => {
    setAsking(action);
  };
  return (
    <>
      <View style={styles.actions}>
        {edit && (
          <Button
            testID="edit"
            variant={edit === 'edit' ? 'secondary' : 'primary'}
            title={t(
              edit === 'edit' ? 'edit' : edit === 'continue' ? 'continueDraft' : 'postAgain',
            )}
            onPress={() => {
              router.push(`/sell/${id}`);
            }}
          />
        )}
        {markSold && (
          <Button
            testID="mark-sold"
            variant="secondary"
            title={t('markSold')}
            disabled={isBusy}
            onPress={ask('mark-sold')}
          />
        )}
        {renew && (
          <Button
            testID="renew"
            variant="secondary"
            title={t('renew')}
            isLoading={running === 'renew'}
            disabled={isBusy || renew.left === 0 || renew.from !== null}
            onPress={() => void run('renew')}
          />
        )}
        {bump && (
          <Button
            testID="bump"
            variant="secondary"
            title={t('bump')}
            isLoading={running === 'bump'}
            disabled={isBusy || bump.from !== null}
            onPress={() => void run('bump')}
          />
        )}
        <Button
          testID="delete"
          variant="plain"
          title={t('remove')}
          disabled={isBusy}
          onPress={ask('delete')}
        />
      </View>
      {renew && (
        <Text size="sm" color="inkMuted">
          {t('renew')}: {t('renewalsLeft', { count: renew.left })}
          {renew.left > 0 && renew.from && ` · ${t('renewFrom', { date: day(renew.from) })}`}
        </Text>
      )}
      {bump && (
        <Text size="sm" color="inkMuted">
          {t('bump')}: {bump.from ? t('bumpFrom', { date: day(bump.from) }) : t('bumpHint')}
        </Text>
      )}
      <ErrorText>{asking === null ? error : undefined}</ErrorText>
      {asking && (
        <Sheet
          title={t(asking === 'delete' ? 'removeTitle' : 'soldTitle')}
          onClose={() => {
            setAsking(null);
          }}
        >
          <Text>{t(asking === 'delete' ? 'removeQuestion' : 'soldQuestion')}</Text>
          <ErrorText>{error}</ErrorText>
          <Button
            testID="confirm"
            variant={asking === 'delete' ? 'danger' : 'primary'}
            title={t(asking === 'delete' ? 'remove' : 'markSold')}
            isLoading={isBusy}
            onPress={() => {
              void run(asking).then((isDone) => {
                if (isDone) setAsking(null);
              });
            }}
          />
        </Sheet>
      )}
    </>
  );
}

/** The text for a refusal: of this list, of the posting flow, or a general one. */
function useRefusal() {
  const mine = useTranslations('mine');
  const sell = useTranslations('sell');
  const codes = useTranslations('codes');
  return (code: string): string => {
    const own = `refusals.${code}` as Parameters<typeof mine>[0];
    if (mine.has(own)) return mine(own);
    const shared = `refusals.${code}` as Parameters<typeof sell>[0];
    if (sell.has(shared)) return sell(shared);
    return codes(code === 'SERVICE_UNAVAILABLE' ? code : 'fallback');
  };
}

const COVER = 88;
const styles = StyleSheet.create({
  head: { flexDirection: 'row', gap: space(3) },
  cover: { width: COVER, height: COVER, borderRadius: radii.md, backgroundColor: colors.line },
  texts: { flex: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
});
