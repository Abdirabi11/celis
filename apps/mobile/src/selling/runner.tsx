import { onlineManager, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { makeCatalog, toSellData } from '@celis/selling/catalog';
import type { SellCatalog } from '@celis/selling/catalog';

import { isNetworkKnown, onCellularChange } from '../lib/cellular';
import { onLowDataChange } from '../lib/low-data';
import { useSessionStatus } from '../lib/session';
import { meQuery, refreshOwnListings } from '../queries';
import { useCatalog } from '../search/use-catalog';

import { tidyFiles } from './drafts';
import { SellingHost } from './host';
import { takePendingPhotos } from './pick';

import type { QueryClient } from '@tanstack/react-query';

let host: SellingHost | null = null;
let isTidy = false;
const listeners = new Set<() => void>();

function setHost(next: SellingHost | null): void {
  host = next;
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export const getSellingHost = () => host;

/** null while nobody is signed in who can sell, or the categories are not there yet. */
export const useSellingHost = () => useSyncExternalStore(subscribe, getSellingHost);

const NOTHING = () => () => undefined;
/** Draws again when a draft is opened or closed, or its publishing moves on. */
export const useHostVersion = (of: SellingHost | null) =>
  useSyncExternalStore(of?.subscribe ?? NOTHING, of?.getVersion ?? (() => 0));

export function useSellCatalog(): SellCatalog | null {
  const { categories, cities, isReady } = useCatalog();
  return useMemo(() => {
    if (!isReady) return null;
    const data = toSellData(categories, cities);
    return makeCatalog(data.categories, data.cities);
  }, [categories, cities, isReady]);
}

let newestCatalog: SellCatalog = makeCatalog([], []);

function openHost(userId: string, cityId: string, client: QueryClient): () => void {
  if (!isTidy) {
    isTidy = true;
    tidyFiles();
  }
  const opened = new SellingHost({
    userId,
    cityId,
    catalog: () => newestCatalog,
    onPublished: () => void refreshOwnListings(client),
  });
  const appState = AppState.addEventListener('change', (state) => {
    // Phones close apps in the background without a word.
    if (state === 'active') opened.wake();
    else opened.flush();
  });
  const stops = [
    () => {
      appState.remove();
    },
    onlineManager.subscribe((isOnline) => {
      if (isOnline) opened.wake();
    }),
    onCellularChange(opened.look),
    onLowDataChange(opened.look),
  ];
  setHost(opened);
  opened.resumeAll();
  void takePendingPhotos(opened);
  return () => {
    for (const stop of stops) stop();
    opened.close();
    setHost(null);
  };
}

/**
 * Part of the whole app and not of a screen: as soon as it is open and somebody is signed in, photos
 * and listings that were under way go on.
 */
export function SellingRunner() {
  const client = useQueryClient();
  const isSignedIn = useSessionStatus() === 'signedIn';
  const { data: me } = useQuery({ ...meQuery(), enabled: isSignedIn });
  const catalog = useSellCatalog();
  // Before that, photos could leave on mobile data without a question.
  const isKnown = useSyncExternalStore(onCellularChange, isNetworkKnown);
  const isReady = isSignedIn && isKnown && catalog !== null && me?.status === 'active';
  const userId = isReady ? me.id : null;
  const home =
    catalog?.cities.find(({ id }) => id === me?.defaultCity?.id) ??
    // Most people need not choose: there is one city at launch.
    (catalog?.cities.length === 1 ? catalog.cities[0] : undefined);
  const cityId = home?.id ?? '';

  useEffect(() => {
    if (catalog) newestCatalog = catalog;
  }, [catalog]);
  useEffect(
    () => (userId === null ? undefined : openHost(userId, cityId, client)),
    [userId, cityId, client],
  );
  return null;
}
