import type { Draft } from '@celis/selling/machine';
import type { DraftStore, StoredDraft } from '@celis/selling/store';

import { storage } from '../lib/storage';

import { deleteFiles, deleteOtherFiles } from './files';

const DRAFT = 'draft:';
/** Accounts that were deleted: what is still running must not bring their drafts back. */
const forgotten = new Set<string>();
const ownerOf = (key: string) => key.split('/')[0] ?? '';

function read(key: string): StoredDraft | null {
  const saved = storage.getString(DRAFT + key);
  if (saved === undefined) return null;
  try {
    return JSON.parse(saved) as StoredDraft;
  } catch {
    return null;
  }
}

const filesOf = (draft: Draft | undefined): string[] =>
  draft?.photos.flatMap(({ blob, source }) =>
    [blob?.name, source?.name].filter((name) => name !== undefined),
  ) ?? [];

/** Written at once, and not in a moment: the app can be killed at any time. */
function write(draft: StoredDraft): void {
  if (forgotten.has(ownerOf(draft.key))) return;
  const kept = read(draft.key)?.draft;
  // The date says which version is newer, here or at the API: only a change counts.
  if (kept && JSON.stringify(kept) === JSON.stringify(draft.draft)) return;
  const before = filesOf(kept);
  storage.set(DRAFT + draft.key, JSON.stringify(draft));
  // Only after that: until then the old draft needs its files.
  const used = new Set(filesOf(draft.draft));
  deleteFiles(before.filter((name) => !used.has(name)));
}

function remove(key: string): void {
  const files = filesOf(read(key)?.draft);
  storage.remove(DRAFT + key);
  storage.remove(ALLOWED + key);
  deleteFiles(files);
}

const allDrafts = (): StoredDraft[] =>
  storage
    .getAllKeys()
    .filter((key) => key.startsWith(DRAFT))
    .flatMap((key) => read(key.slice(DRAFT.length)) ?? []);

/** Newest first. Only this person's: people share phones. */
export const draftsOf = (userId: string): StoredDraft[] =>
  allDrafts()
    .filter(({ key }) => ownerOf(key) === userId)
    .sort((a, b) => b.updatedAt - a.updatedAt);

export const phoneDrafts: DraftStore = {
  get: (key) => Promise.resolve(read(key)),
  put: (draft) => {
    try {
      write(draft);
      return Promise.resolve();
    } catch (error) {
      // The phone is full.
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  },
  remove: (key) => {
    remove(key);
    return Promise.resolve();
  },
  list: (userId) => Promise.resolve(draftsOf(userId)),
};

/** After a listing or a whole account was deleted. */
export function forgetDrafts(userId: string, listingId?: string): void {
  if (listingId === undefined) forgotten.add(userId);
  for (const { key, draft } of draftsOf(userId)) {
    if (listingId === undefined || draft.listingId === listingId) remove(key);
  }
}

/** Once at the start of the app, before anything is added. */
export const tidyFiles = () => {
  deleteOtherFiles(new Set(allDrafts().flatMap(({ draft }) => filesOf(draft))));
};

// ── Mobile data ──────────────────────────────────────────────────────────────

const ALLOWED = 'draft-on-mobile-data:';
/** The seller allowed it for this draft. Kept, so that nobody is asked again after a restart. */
export const isDataAllowed = (key: string) => storage.getBoolean(ALLOWED + key) === true;
export const allowData = (key: string) => {
  storage.set(ALLOWED + key, true);
};
