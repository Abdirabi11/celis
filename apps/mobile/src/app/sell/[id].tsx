import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';
import { useTranslations } from 'use-intl';

import type { SellCatalog } from '@celis/selling/catalog';
import { START_KINDS, toServerListing } from '@celis/selling/start';

import { Button } from '../../components/button';
import { Heading } from '../../components/heading';
import { Screen } from '../../components/screen';
import { useIsOnline } from '../../lib/network';
import { goBack } from '../../login/after-sign-in';
import { listingQuery } from '../../queries';
import { Flow } from '../../selling/flow';
import { Loading, LoadingFailed, SellGate } from '../../selling/gate';

import type { SellingHost } from '../../selling/host';

/** Goes on with a draft, changes an online listing, or posts a refused or expired one again. */
export default function EditListing() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SellGate>{(host, catalog) => <Edit id={id} host={host} catalog={catalog} />}</SellGate>;
}

function Edit({ id, host, catalog }: { id: string; host: SellingHost; catalog: SellCatalog }) {
  const t = useTranslations('sell');
  // Not the copy on the phone: it may have been changed on the website since.
  const listing = useQuery({ ...listingQuery(id), staleTime: 0 });
  const isOnline = useIsOnline();
  const draft = host.ofListing(id);
  /** Once for each visit, or a listing that was just published would be opened again. */
  const startedFor = useRef<SellingHost | null>(null);
  const fresh = listing.isFetchedAfterMount && listing.isSuccess ? listing.data : undefined;
  const hasFailed = (listing.isError && !listing.isFetching) || (!fresh && !isOnline);
  const kind = fresh && START_KINDS[fresh.status];

  useEffect(() => {
    if (startedFor.current === host) return;
    if (fresh && kind) {
      startedFor.current = host;
      host.start({ kind, listing: toServerListing(fresh) });
    } else if (hasFailed && host.startOffline(id)) {
      startedFor.current = host;
    }
  }, [fresh, kind, hasFailed, host, id]);

  if (kind === null) {
    return (
      <Screen>
        <Heading title={t('lockedTitle')} text={t('lockedText')} />
        <Button title={t('myListings')} onPress={goBack} />
      </Screen>
    );
  }
  if (!draft) {
    return hasFailed ? <LoadingFailed onRetry={() => void listing.refetch()} /> : <Loading />;
  }
  const finish = () => {
    host.finish(draft.key);
  };
  return (
    <Flow
      key={draft.number}
      draft={draft}
      catalog={catalog}
      onSeen={finish}
      onAnother={() => {
        router.navigate('/post');
      }}
      onDiscarded={() => {
        finish();
        goBack();
      }}
    />
  );
}
