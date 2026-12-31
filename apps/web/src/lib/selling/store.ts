import type { Draft } from './machine';

/** A draft in this browser, with its photos. */
export interface StoredDraft {
  /** `{user}/new`, or `{user}/{listing}`. People share phones: nobody sees the drafts of others. */
  key: string;
  draft: Draft;
  updatedAt: number;
}

const NAME = 'celis-selling';
const DRAFTS = 'drafts';

export const draftKey = (userId: string, listingId: string | null) =>
  `${userId}/${listingId ?? 'new'}`;
const allOf = (userId: string) => IDBKeyRange.bound(`${userId}/`, `${userId}/\uFFFF`);

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(DRAFTS, { keyPath: 'key' });
    };
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error('IndexedDB'));
    };
  });
}

async function run<T>(
  mode: IDBTransactionMode,
  action: (drafts: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(DRAFTS, mode);
      const request = action(transaction.objectStore(DRAFTS));
      transaction.oncomplete = () => {
        resolve(request.result);
      };
      transaction.onabort = () => {
        reject(transaction.error ?? new Error('IndexedDB'));
      };
    });
  } finally {
    database.close();
  }
}

export interface DraftStore {
  get: (key: string) => Promise<StoredDraft | null>;
  put: (draft: StoredDraft) => Promise<void>;
  remove: (key: string) => Promise<void>;
  /** Newest first. */
  list: (userId: string) => Promise<StoredDraft[]>;
}

/** Throws where the browser allows no storage, e.g. when the phone is full. */
export const browserDrafts: DraftStore = {
  get: async (key) =>
    (await run('readonly', (drafts) => drafts.get(key) as IDBRequest<StoredDraft | undefined>)) ??
    null,
  put: async (draft) => {
    await run('readwrite', (drafts) => drafts.put(draft));
  },
  remove: async (key) => {
    await run('readwrite', (drafts) => drafts.delete(key));
  },
  list: async (userId) => {
    const found = await run(
      'readonly',
      (drafts) => drafts.getAll(allOf(userId)) as IDBRequest<StoredDraft[]>,
    );
    return found.sort((a, b) => b.updatedAt - a.updatedAt);
  },
};

/** Everything of everybody: after an account was deleted. */
export function forgetAllDrafts(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve();
      return;
    }
    const request = indexedDB.deleteDatabase(NAME);
    request.onsuccess =
      request.onerror =
      request.onblocked =
        () => {
          resolve();
        };
  });
}
