import { randomUUID } from 'expo-crypto';

import type { SellingApi } from '@celis/selling/api';
import type { SellCatalog } from '@celis/selling/catalog';
import { SellController } from '@celis/selling/controller';
import { limiter } from '@celis/selling/limiter';
import { Pauses } from '@celis/selling/pause';
import type { Compressor } from '@celis/selling/photos';
import { chooseDraft } from '@celis/selling/start';
import type { StartWith } from '@celis/selling/start';
import { draftKey } from '@celis/selling/store';
import type { StoredDraft } from '@celis/selling/store';

import { isCellular } from '../lib/cellular';
import { isLowDataOn } from '../lib/low-data';

import { phoneCompressor } from './compress';
import { DataGuard } from './data-guard';
import { allowData, draftsOf, forgetDrafts, isDataAllowed, phoneDrafts } from './drafts';
import { phoneApi } from './phone-api';

/** Blueprint §1.4: a phone on 3G does not get faster with more. */
const PARALLEL_ON_CELLULAR = 2;
const PARALLEL_ON_WIFI = 3;
const parallelUploads = () => (isCellular() ? PARALLEL_ON_CELLULAR : PARALLEL_ON_WIFI);
/** Writing takes less than a millisecond, so nearly nothing can be lost. */
const KEEP_AFTER_MS = 50;

export interface OpenDraft {
  key: string;
  /** A new one each time: the same key is used again for the next listing. */
  number: number;
  controller: SellController;
  guard: DataGuard;
  /** The seller had begun it before. */
  isKept: boolean;
  /** The same photo was chosen twice, and left out. */
  hasDuplicate: boolean;
}

interface Options {
  userId: string;
  /** The newest one: admins change categories while the app is open. */
  catalog: () => SellCatalog;
  /** Where a new listing is, until the seller says something else. */
  cityId: string;
  /** Something was published. */
  onPublished: () => void;
}

const liveCatalog = (now: () => SellCatalog): SellCatalog => ({
  get categories() {
    return now().categories;
  },
  get cities() {
    return now().cities;
  },
  category: (id) => now().category(id),
  pathTo: (id) => now().pathTo(id),
});

/** An online listing changes only when the seller says so: nothing to do before it is opened. */
const isUnfinished = ({ draft }: StoredDraft) =>
  draft.mode === 'new' ||
  draft.wantsPublish ||
  draft.photos.some(({ status }) => status !== 'ready');

/**
 * All drafts of the signed-in seller that are being worked on. It lives as long as the app and not as
 * long as a screen: photos go on while people look around, and after the app was killed everything
 * goes on when it is opened again.
 */
export class SellingHost {
  private readonly open = new Map<string, OpenDraft>();
  /** Listing that somebody opened → key of its draft. */
  private readonly keys = new Map<string, string>();
  private readonly listeners = new Set<() => void>();
  private readonly catalog: SellCatalog;
  /** Limits for the phone as a whole: several drafts can go on at the same time. */
  private readonly compressor: Compressor;
  private readonly api: SellingApi;
  private version = 0;
  private opened = 0;

  constructor(private readonly options: Options) {
    this.catalog = liveCatalog(options.catalog);
    const compressing = limiter(() => 1);
    const sending = limiter(parallelUploads);
    this.compressor = {
      ...phoneCompressor,
      compress: (file) => compressing(() => phoneCompressor.compress(file)),
    };
    this.api = {
      ...phoneApi,
      put: (...photo) => sending(() => phoneApi.put(...photo)),
    };
  }

  /** For `useSyncExternalStore`: a draft was opened or closed, or its publishing has moved on. */
  readonly getVersion = (): number => this.version;
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Goes on with everything that this phone has. */
  resumeAll(): void {
    for (const stored of draftsOf(this.options.userId)) {
      if (isUnfinished(stored)) this.reopen(stored);
    }
  }

  private reopen({ key, draft }: StoredDraft): OpenDraft {
    const current = this.open.get(key);
    if (current) return current;
    const opened = this.add(key, draft, true);
    opened.controller.start();
    return opened;
  }

  startNew(): OpenDraft {
    return this.start({ kind: 'new', cityId: this.options.cityId });
  }

  /** For photos that come back after Android had closed the app behind the camera. */
  reopenByKey(key: string): OpenDraft | undefined {
    const stored = draftsOf(this.options.userId).find((one) => one.key === key);
    if (stored) return this.reopen(stored);
    return key === draftKey(this.options.userId, null) ? this.startNew() : undefined;
  }

  start(startWith: StartWith): OpenDraft {
    // What was typed a moment ago counts too.
    this.flush();
    const { userId } = this.options;
    const { key, draft, isFromStore } = chooseDraft({
      stored: draftsOf(userId),
      userId,
      startWith,
      catalog: this.catalog,
    });
    if (startWith.kind !== 'new') this.keys.set(startWith.listing.id, key);
    const current = this.open.get(key);
    if (current) {
      const isOver = current.controller.getState().publishing.status === 'done';
      // The result of the last new listing waits to be seen.
      if (isOver ? startWith.kind === 'new' : isFromStore || startWith.kind === 'new') {
        return current;
      }
      this.finish(key);
    }
    const opened = this.add(key, draft, isFromStore);
    opened.controller.start();
    return opened;
  }

  /** The draft of a listing that `start` was called for. */
  ofListing(listingId: string): OpenDraft | undefined {
    const key = this.keys.get(listingId);
    return key === undefined ? undefined : this.open.get(key);
  }

  /** What this phone has of a listing, for opening it without internet. */
  startOffline(listingId: string): OpenDraft | undefined {
    const stored = draftsOf(this.options.userId).find(({ draft }) => draft.listingId === listingId);
    if (!stored) return undefined;
    this.keys.set(listingId, stored.key);
    return this.reopen(stored);
  }

  get(key: string): OpenDraft | undefined {
    return this.open.get(key);
  }

  /** The draft for a new listing, if there is one. */
  newDraft(): OpenDraft | undefined {
    return this.open.get(draftKey(this.options.userId, null));
  }

  /** A listing was deleted: its draft must not bring it back. */
  forget(listingId: string): void {
    for (const { key, controller } of [...this.open.values()]) {
      if (controller.getState().listingId === listingId) this.finish(key);
    }
    forgetDrafts(this.options.userId, listingId);
  }

  /** Closes a draft. What is not published stays on the phone. */
  finish(key: string): void {
    this.open.get(key)?.controller.close();
    this.open.delete(key);
    this.changed();
  }

  readonly flush = (): void => {
    for (const { controller } of this.open.values()) controller.flush();
  };

  /** The connection is back, or somebody looks at the app again. */
  readonly wake = (): void => {
    for (const { controller, guard } of this.open.values()) {
      guard.look();
      controller.wake();
    }
  };

  /** The network or a setting has changed. */
  readonly look = (): void => {
    for (const { guard } of this.open.values()) guard.look();
  };

  close(): void {
    for (const { controller } of this.open.values()) controller.close();
    this.open.clear();
  }

  private add(key: string, draft: StoredDraft['draft'], isKept: boolean): OpenDraft {
    const guard = new DataGuard({
      isSaving: () => isCellular() && isLowDataOn(),
      photos: () => controller.getState().photos,
      isAllowed: () => isDataAllowed(key),
      allow: () => {
        allowData(key);
      },
    });
    const controller: SellController = new SellController(draft, {
      api: this.api,
      store: phoneDrafts,
      compressor: this.compressor,
      pauses: new Pauses(),
      catalog: this.catalog,
      storeKey: key,
      keepsSources: true,
      uuid: randomUUID,
      maxParallel: parallelUploads,
      maySend: guard.pass,
      keepAfterMs: KEEP_AFTER_MS,
      // The session says it itself (banners.tsx). The draft waits on the phone.
      onSignedOut: () => undefined,
      onDuplicatePhoto: () => {
        opened.hasDuplicate = true;
        this.changed();
      },
    });
    let { status } = controller.getState().publishing;
    controller.subscribe(() => {
      guard.look();
      const now = controller.getState().publishing.status;
      if (now === status) return;
      status = now;
      if (now === 'done') this.options.onPublished();
      this.changed();
    });
    const opened: OpenDraft = {
      key,
      number: ++this.opened,
      controller,
      guard,
      isKept,
      hasDuplicate: false,
    };
    this.open.set(key, opened);
    this.changed();
    return opened;
  }

  private changed(): void {
    this.version++;
    for (const listener of this.listeners) listener();
  }
}
