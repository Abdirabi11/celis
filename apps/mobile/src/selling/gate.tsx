import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useTranslations } from 'use-intl';

import type { SellCatalog } from '@celis/selling/catalog';

import { Button } from '../components/button';
import { Heading } from '../components/heading';
import { Screen } from '../components/screen';
import { Skeleton } from '../components/skeleton';
import { useLocaleSwitch } from '../i18n/provider';
import { useIsOnline } from '../lib/network';
import { useSessionStatus } from '../lib/session';
import { categoriesQuery, locationsQuery, meQuery } from '../queries';

import { useHostVersion, useSellCatalog, useSellingHost } from './runner';

import type { SellingHost } from './host';
import type { ReactNode } from 'react';

/** Shows its content to people who can sell, and the others why they cannot: now, not after seven steps. */
export function SellGate({
  children,
}: {
  children: (host: SellingHost, catalog: SellCatalog) => ReactNode;
}) {
  const t = useTranslations();
  const isSignedIn = useSessionStatus() === 'signedIn';
  const { data: me } = useQuery({ ...meQuery(), enabled: isSignedIn });
  const host = useSellingHost();
  useHostVersion(host);
  const catalog = useSellCatalog();

  if (!isSignedIn) {
    return (
      <Screen>
        <Heading title={t('sell.title')} text={t('mobile.signInToSell')} />
        <Button
          testID="sign-in"
          title={t('login.title')}
          onPress={() => {
            router.push('/login');
          }}
        />
      </Screen>
    );
  }
  if (me && me.status !== 'active') {
    return (
      <Screen>
        <Heading title={t('sell.restrictedTitle')} text={t('sell.restrictedText')} />
      </Screen>
    );
  }
  if (me && !me.identities.some(({ type, verifiedAt }) => type === 'phone' && verifiedAt)) {
    return (
      <Screen>
        <Heading title={t('sell.phoneTitle')} text={t('sell.phoneText')} />
        <Button
          title={t('sell.signInWithPhone')}
          onPress={() => {
            router.navigate('/settings');
          }}
        />
      </Screen>
    );
  }
  if (!me || !host || !catalog) return <Preparing />;
  return children(host, catalog);
}

/** Account and categories are kept on the phone: only a first start has to wait for them. */
function Preparing() {
  const { locale } = useLocaleSwitch();
  const isOnline = useIsOnline();
  const queries = [
    useQuery(meQuery()),
    useQuery(categoriesQuery(locale)),
    useQuery(locationsQuery(locale)),
  ];
  const hasFailed = queries.some(
    ({ isError, isPending, isFetching }) => (isError && !isFetching) || (isPending && !isOnline),
  );
  if (!hasFailed) return <Loading />;
  return (
    <LoadingFailed
      onRetry={() => {
        for (const { isSuccess, refetch } of queries) if (!isSuccess) void refetch();
      }}
    />
  );
}

export function Loading() {
  const t = useTranslations('common');
  return (
    <Screen>
      <Heading title={t('loading')} />
      <Skeleton height={160} />
    </Screen>
  );
}

export function LoadingFailed({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations();
  return (
    <Screen>
      <Heading title={t('mobile.sellFailed')} />
      <Button testID="retry" title={t('common.retry')} onPress={onRetry} />
    </Screen>
  );
}
