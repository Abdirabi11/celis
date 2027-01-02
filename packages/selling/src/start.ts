import type { Listing } from '@celis/contracts';

import { formOf } from './form.js';
import { checkState, EMPTY_DRAFT, startState } from './machine.js';
import { draftKey } from './store.js';

import type { SellCatalog } from './catalog.js';
import type { ListingBody, ListingToEdit } from './form.js';
import type { Draft, SellPhoto } from './machine.js';
import type { StoredDraft } from './store.js';

export interface ServerListing extends ListingToEdit {
  id: string;
  updatedAt: string;
  photos: { mediaId: string; url: string }[];
}

/** What a page of the posting flow begins with. */
export type StartWith =
  | { kind: 'new'; cityId: string }
  /** A draft at the API, or a listing that is online. */
  | { kind: 'draft' | 'edit'; listing: ServerListing }
  /** Refused or expired: the API does not change those, so a new one begins with its content. */
  | { kind: 'copy'; listing: ServerListing };

const bodyOf = (listing: ServerListing): ListingBody => ({
  categoryId: listing.categoryId,
  title: listing.title,
  description: listing.description,
  priceMinor: listing.priceMinor,
  currency: 'USD',
  isFree: listing.isFree,
  isNegotiable: listing.isNegotiable,
  condition: listing.condition,
  cityId: listing.cityId,
  districtId: listing.districtId,
  landmarkText: listing.landmarkText,
  attributes: listing.attributes,
  contactPrefs: { call: listing.call, whatsapp: listing.whatsapp, chat: false },
  mediaIds: listing.photos.map(({ mediaId }) => mediaId),
});

const photosOf = (listing: ServerListing): SellPhoto[] =>
  listing.photos.map(({ mediaId, url }) => ({
    id: mediaId,
    status: 'ready',
    progress: 1,
    blob: null,
    sha256: null,
    originalBytes: null,
    mediaId,
    url,
    error: null,
  }));

/** Goes on with what this browser has, unless the listing was changed elsewhere after that. */
export function chooseDraft({
  stored,
  userId,
  startWith,
  catalog,
}: {
  stored: StoredDraft[];
  userId: string;
  startWith: StartWith;
  catalog: SellCatalog;
}): { key: string; draft: Draft; isFromStore: boolean } {
  if (startWith.kind === 'new') {
    const key = draftKey(userId, null);
    const kept = stored.find((one) => one.key === key);
    if (kept) return { key, draft: kept.draft, isFromStore: true };
    const form = { ...EMPTY_DRAFT.form, cityId: startWith.cityId };
    return { key, draft: { ...EMPTY_DRAFT, form }, isFromStore: false };
  }

  const { kind, listing } = startWith;
  const ownKey = draftKey(userId, listing.id);
  const kept =
    stored.find(({ draft }) => draft.listingId === listing.id) ??
    stored.find(({ key }) => key === ownKey);
  const key = kept?.key ?? ownKey;
  const fromServer: Draft = {
    ...EMPTY_DRAFT,
    form: formOf(listing, catalog),
    photos: photosOf(listing),
    step: 'review',
  };
  if (kind === 'copy') {
    // It may have a draft of its own by now, which is another listing for the API.
    if (kept && kept.draft.listingId !== listing.id) {
      return { key, draft: kept.draft, isFromStore: true };
    }
    return { key: ownKey, draft: atFirstProblem(fromServer, catalog), isFromStore: false };
  }

  const known = {
    mode: kind === 'edit' ? ('edit' as const) : ('new' as const),
    listingId: listing.id,
    saved: bodyOf(listing),
    savedAt: listing.updatedAt,
    creating: null,
  };
  if (
    kept &&
    (kept.draft.savedAt === listing.updatedAt || kept.updatedAt > Date.parse(listing.updatedAt))
  ) {
    return { key, draft: { ...kept.draft, ...known }, isFromStore: true };
  }
  const draft = { ...fromServer, ...known };
  return {
    key,
    draft: kind === 'edit' ? draft : atFirstProblem(draft, catalog),
    isFromStore: false,
  };
}

/** A draft without photos opens there; a complete one at the end. */
function atFirstProblem(draft: Draft, catalog: SellCatalog): Draft {
  if (draft.photos.length === 0) return { ...draft, step: 'photos' };
  const isComplete = checkState(startState(draft), catalog).problems.length === 0;
  return { ...draft, step: isComplete ? 'review' : 'category' };
}

/** What the API lets a seller do with a listing in this status. */
export const START_KINDS = {
  draft: 'draft',
  active: 'edit',
  rejected: 'copy',
  expired: 'copy',
  pending_review: null,
  sold: null,
  removed: null,
} as const satisfies Record<Listing['status'], Exclude<StartWith, { kind: 'new' }>['kind'] | null>;

export const toServerListing = (listing: Listing): ServerListing => ({
  id: listing.id,
  updatedAt: listing.updatedAt,
  title: listing.title,
  description: listing.description,
  priceMinor: listing.priceMinor,
  isFree: listing.isFree,
  isNegotiable: listing.isNegotiable,
  condition: listing.condition,
  categoryId: listing.category.id,
  cityId: listing.city.id,
  districtId: listing.district?.id ?? null,
  landmarkText: listing.landmarkText,
  attributes: listing.attributes,
  call: listing.contactPrefs.call,
  whatsapp: listing.contactPrefs.whatsapp,
  photos: listing.photos.map(({ mediaId, variants }) => ({ mediaId, url: variants.card.url })),
});
