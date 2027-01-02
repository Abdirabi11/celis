import type { Draft } from './machine.js';

/** A draft on this device, with its photos. */
export interface StoredDraft {
  /** `{user}/new`, or `{user}/{listing}`. People share phones: nobody sees the drafts of others. */
  key: string;
  draft: Draft;
  updatedAt: number;
}

export const draftKey = (userId: string, listingId: string | null) =>
  `${userId}/${listingId ?? 'new'}`;

export interface DraftStore {
  get: (key: string) => Promise<StoredDraft | null>;
  put: (draft: StoredDraft) => Promise<void>;
  remove: (key: string) => Promise<void>;
  /** Newest first. */
  list: (userId: string) => Promise<StoredDraft[]>;
}
