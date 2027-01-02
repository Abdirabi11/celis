import { useLocalSearchParams } from 'expo-router';

import { MyListings } from '../selling/my-listings';

/** `?listing=`: one listing by itself, e.g. the one that a new listing would repeat. */
export default function MyListingsScreen() {
  const { listing } = useLocalSearchParams<{ listing?: string }>();
  return <MyListings only={listing ?? null} />;
}
