import { isTemporary, PostError } from './errors.js';
import { changesOf, problemsOfApi } from './form.js';
import { checkState, draftOf, hasContent, problemsOf, reduce, startState } from './machine.js';
import { Uploads } from './uploads.js';

import type { ListingState, SellingApi } from './api.js';
import type { SellCatalog } from './catalog.js';
import type { ListingBody, Problem } from './form.js';
import type { Draft, Outcome, SellEvent, SellPhoto, SellState } from './machine.js';
import type { Pauses } from './pause.js';
import type { Compressor, PhotoFile } from './photos.js';
import type { DraftStore } from './store.js';

export interface ControllerOptions {
  api: SellingApi;
  store: DraftStore;
  compressor: Compressor;
  pauses: Pauses;
  catalog: SellCatalog;
  /** Where this device keeps the draft. */
  storeKey: string;
  /** Leads to the sign-in page. The draft waits here until the seller is back. */
  onSignedOut: () => void;
  onDuplicatePhoto: () => void;
  /**
   * The chosen files stay where they are when the app is closed (phones), so that a photo which was
   * not made smaller yet can go on as well.
   */
  keepsSources?: boolean;
  /** Where `crypto.randomUUID` does not exist. */
  uuid?: () => string;
  /** See `Uploads`. */
  maxParallel?: () => number;
  maySend?: (signal: AbortSignal) => Promise<void>;
  /** Milliseconds after a change until this device has it. */
  keepAfterMs?: number;
  /** Milliseconds without a change before the API gets it. */
  saveAfterMs?: number;
}

/** The answer to a request shows that the listing is not what we think it is. */
class StaleError extends Error {}

/**
 * Connects the rules (machine.ts) with the outside: keeps the draft in the browser, saves it at the
 * API, sends photos and publishes. Every step can be interrupted and repeated.
 */
export class SellController {
  private state: SellState;
  private readonly listeners = new Set<() => void>();
  private readonly uploads: Uploads;
  private keepTimer: ReturnType<typeof setTimeout> | undefined;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  /** Saves run one after the other. */
  private savingNow: Promise<unknown> = Promise.resolve();
  private isPublishing = false;
  private isClosed = false;
  private isDiscarded = false;
  /** Refused by the API: not sent again before something changes. */
  private refusedBody: string | null = null;

  constructor(
    draft: Draft,
    private readonly options: ControllerOptions,
  ) {
    this.state = startState(draft);
    const { api, compressor, pauses, onSignedOut, onDuplicatePhoto, maxParallel, maySend } =
      options;
    this.uploads = new Uploads({
      api,
      compressor,
      pauses,
      onSignedOut,
      maxParallel,
      maySend,
      update: (id, change) => {
        this.dispatch({ type: 'photoUpdated', id, change });
      },
      isDuplicate: (id, sha256) =>
        this.state.photos.some((photo) => photo.id !== id && photo.sha256 === sha256),
      onDuplicate: (id) => {
        this.dispatch({ type: 'photoRemoved', id });
        onDuplicatePhoto();
      },
    });
  }

  private uuid(): string {
    return this.options.uuid?.() ?? crypto.randomUUID();
  }

  /** Goes on where the draft was left. Also after signing in again. */
  start(): void {
    const attached = new Set(this.state.saved?.mediaIds);
    for (const photo of this.state.photos) {
      // Uploads that no listing has yet are deleted after a day: ask again, which costs nothing.
      if (!photo.mediaId || !attached.has(photo.mediaId)) this.uploads.resume(photo);
    }
    if (this.state.wantsPublish) void this.publish();
    // What was typed without a connection, or right before the app was closed.
    else this.saveSoon();
  }

  close(): void {
    if (this.isClosed) return;
    this.isClosed = true;
    this.flush();
    clearTimeout(this.saveTimer);
    this.uploads.close();
  }

  readonly getState = (): SellState => this.state;
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly dispatch = (event: SellEvent): void => {
    if (this.isClosed) return;
    const before = this.state;
    this.state = reduce(before, event, this.options.catalog);
    if (this.state === before) return;
    for (const listener of this.listeners) listener();
    // Progress is not worth a write each time.
    if (event.type !== 'photoUpdated' || event.change.status !== undefined) this.keepSoon();
    if (before.form !== this.state.form || before.photos !== this.state.photos) this.saveSoon();
    if (this.state.wantsPublish && (!before.wantsPublish || event.type === 'photoUpdated')) {
      void this.publish();
    }
  };

  // ── Photos ───────────────────────────────────────────────────────────────

  addPhotos(files: readonly PhotoFile[]): void {
    const photos = files.map((file): SellPhoto => ({
      id: this.uuid(),
      status: 'preparing',
      progress: 0,
      blob: null,
      source: this.options.keepsSources === true ? file : null,
      sha256: null,
      originalBytes: file.size,
      mediaId: null,
      url: null,
      error: null,
    }));
    this.dispatch({ type: 'photosAdded', photos });
    // Only those that still had room.
    photos.forEach(({ id }, i) => {
      const file = files[i];
      if (file && this.state.photos.some((photo) => photo.id === id)) this.uploads.add(id, file);
    });
  }

  removePhoto(id: string): void {
    this.dispatch({ type: 'photoRemoved', id });
    if (!this.state.photos.some((photo) => photo.id === id)) this.uploads.cancel(id);
  }

  retryPhoto(id: string): void {
    const photo = this.state.photos.find((one) => one.id === id);
    if (photo) this.uploads.resume(photo);
  }

  /** The connection is back, or somebody does not want to wait. */
  readonly wake = (): void => {
    this.options.pauses.wake();
    if (this.state.saving === 'offline') this.saveSoon(0);
  };

  // ── On this device ───────────────────────────────────────────────────────

  /** Not put off by the next change: somebody who types without a pause must not lose it all. */
  private keepSoon(): void {
    this.keepTimer ??= setTimeout(this.flush, this.options.keepAfterMs ?? 300);
  }

  /** Writes the draft now: the page may be gone in a moment. */
  readonly flush = (): void => {
    clearTimeout(this.keepTimer);
    this.keepTimer = undefined;
    // Or a screen that closes afterwards would bring it back.
    if (this.isDiscarded) return;
    const { store, storeKey: key } = this.options;
    const draft = draftOf(this.state);
    const isOver = this.state.publishing.status === 'done';
    const written =
      isOver || !hasContent(draft)
        ? store.remove(key)
        : store.put({ key, updatedAt: Date.now(), draft: withoutUnfinished(draft) });
    // Without storage everything still works until the page is closed.
    written.catch((error: unknown) => {
      console.warn('The draft could not be kept', error);
    });
  };

  /** Throws the draft away, here and at the API. */
  async discard(): Promise<void> {
    const { api, store, storeKey } = this.options;
    if (this.state.listingId && this.state.mode === 'new') await api.remove(this.state.listingId);
    this.isClosed = true;
    this.isDiscarded = true;
    clearTimeout(this.keepTimer);
    clearTimeout(this.saveTimer);
    this.uploads.close();
    await store.remove(storeKey).catch(() => undefined);
  }

  // ── At the API ───────────────────────────────────────────────────────────

  private saveSoon(ms = this.options.saveAfterMs ?? 3_000): void {
    // A listing that is online changes only when the seller says so.
    if (this.state.mode === 'edit' || this.state.wantsPublish) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      if (this.isClosed || this.state.wantsPublish) return;
      this.save().catch((error: unknown) => {
        // Not the moment to complain: publishing will.
        if (isSignedOut(error)) this.options.onSignedOut();
      });
    }, ms);
  }

  /** null while something is missing. Photos that are not ready yet follow later. */
  private body(): ListingBody | null {
    const { body } = checkState(this.state, this.options.catalog);
    return body && { ...body, mediaIds: this.state.photos.flatMap(readyMediaId) };
  }

  /** Brings the API up to date. Rejects when it could not be done. */
  private save(): Promise<ListingState | null> {
    const run = this.savingNow.then(() => this.saveNow());
    this.savingNow = run.catch(() => undefined);
    return run;
  }

  private async saveNow(): Promise<ListingState | null> {
    const body = this.body();
    if (!body || this.isClosed) return null;
    if (this.refusedBody === JSON.stringify(body) && !this.state.wantsPublish) return null;
    const { api } = this.options;
    const { listingId, saved, creating } = this.state;
    try {
      if (listingId === null || saved === null) {
        const request = creating ?? { key: this.uuid(), body };
        this.dispatch({ type: 'savingStarted', creating: request });
        // Before it is sent: after a crash the same request has to be repeated, not a new one made.
        this.flush();
        const listing = await api.create(request.key, request.body);
        this.wasSaved(listing, request.body);
        // What was typed while the first request had no answer.
        return await this.saveNow();
      }
      const changes = changesOf(saved, body);
      if (Object.keys(changes).length === 0) return null;
      this.dispatch({ type: 'savingStarted' });
      const listing = await api.update(listingId, changes);
      this.wasSaved(listing, body);
      return listing;
    } catch (error) {
      this.saveFailed(error, body);
      const isOver = !isTemporary(error) && !isSignedOut(error);
      // An old request was refused, not what the form says now.
      if (creating && isOver && this.state.creating === null) return this.saveNow();
      throw error;
    }
  }

  private wasSaved(listing: ListingState, body: ListingBody): void {
    this.refusedBody = null;
    this.dispatch({ type: 'saved', listingId: listing.id, body, savedAt: listing.updatedAt });
  }

  private saveFailed(error: unknown, body: ListingBody): void {
    if (this.state.saving !== 'saving') return; // The first of two requests has said it already.
    if (isTemporary(error) || isSignedOut(error)) {
      this.dispatch({ type: 'saveFailed', isOffline: true });
      return;
    }
    const code = error instanceof PostError ? error.code : '';
    this.refusedBody = JSON.stringify(body);
    // Deleted on another device: a new draft.
    const isGone = code === 'NOT_FOUND' && this.state.mode === 'new';
    this.dispatch({
      type: 'saveFailed',
      isOffline: false,
      forget: isGone ? 'listing' : 'request',
    });
  }

  // ── Publishing ───────────────────────────────────────────────────────────

  /**
   * Until it is done, refused, or the seller changes their mind. Runs again whenever a photo moves on.
   * After an answer got lost, the same calls are safe to repeat: see the API's README.
   */
  private async publish(): Promise<void> {
    if (this.isPublishing) return;
    this.isPublishing = true;
    clearTimeout(this.saveTimer);
    try {
      let refusals = 0;
      for (let tries = 1; this.state.wantsPublish && !this.isClosed;) {
        const { photos } = this.state;
        // Also after a reload: a category may be gone by now, and an older version is not what the
        // seller wants to publish.
        const problems = problemsOf(this.state, this.options.catalog);
        if (problems.length > 0) {
          this.refuse(problems);
          return;
        }
        if (photos.some(({ status }) => status !== 'ready')) {
          this.waitFor('photos');
          return; // photoUpdated calls again.
        }
        this.dispatch({ type: 'publishSending' });
        try {
          const outcome = await this.send();
          this.dispatch({ type: 'published', outcome });
          this.flush();
          return;
        } catch (error) {
          if (isSignedOut(error)) {
            this.waitFor('network');
            this.flush();
            this.options.onSignedOut();
            return;
          }
          if (isTemporary(error)) {
            this.waitFor('network');
            await this.options.pauses.after(tries++);
          } else if (error instanceof StaleError && ++refusals < 3) {
            // The next round starts from what the API has.
          } else if (!this.explain(error)) {
            return;
          }
        }
      }
    } finally {
      this.isPublishing = false;
    }
  }

  private waitFor(reason: 'photos' | 'network'): void {
    const { publishing } = this.state;
    if (publishing.status === 'waiting' && publishing.reason === reason) return;
    this.dispatch({ type: 'publishWaiting', reason });
  }

  private async send(): Promise<Outcome> {
    const { api } = this.options;
    const { mode } = this.state;
    let changed: ListingState | null = null;
    try {
      changed = await this.save();
    } catch (error) {
      if (!(error instanceof PostError) || mode === 'edit') throw error;
      if (error.code === 'NOT_FOUND' || error.code === 'IDEMPOTENCY_KEY_REUSED') {
        throw new StaleError();
      }
      // It was published before, but the answer got lost.
      if (error.code !== 'LISTING_STATE_INVALID') throw error;
    }
    const { listingId } = this.state;
    if (listingId === null) throw new StaleError();
    if (mode === 'edit') return outcomeOf(changed ?? (await api.get(listingId)));
    try {
      return outcomeOf(await api.publish(listingId));
    } catch (error) {
      if (error instanceof PostError && error.code === 'LISTING_STATE_INVALID') {
        // The same: it was refused, and we never heard of it.
        const listing = await api.get(listingId);
        if (listing.status === 'rejected') return outcomeOf(listing);
      }
      throw error;
    }
  }

  /** Shows why it was refused. True: something was repaired, so try again. */
  private explain(error: unknown): boolean {
    const { code, details } =
      error instanceof PostError ? error : { code: 'fallback', details: undefined };
    if (code === 'VALIDATION_FAILED') {
      const { problems, badPhotos } = problemsOfApi(details);
      const ids = this.state.photos.flatMap(readyMediaId);
      const lost = this.state.photos.filter(
        ({ mediaId }) => mediaId !== null && badPhotos.some((index) => ids[index] === mediaId),
      );
      const [again, gone] = [
        lost.filter(({ blob }) => blob !== null),
        lost.filter(({ blob }) => blob === null),
      ];
      for (const { id } of gone) {
        this.dispatch({
          type: 'photoUpdated',
          id,
          change: { status: 'failed', error: 'gone', mediaId: null },
        });
      }
      if (problems.length === 0 && gone.length === 0 && again.length > 0) {
        // The upload was deleted, e.g. after a day without a listing. We still have the photo.
        for (const photo of again) this.uploads.resume(photo);
        return true;
      }
      this.refuse(
        gone.length > 0
          ? [{ field: 'photos', rule: 'photosFailed' }, ...problems]
          : problems.length > 0
            ? problems
            : [{ field: 'title', rule: 'check' }],
      );
      return false;
    }
    const existing = (details as { existingListingId?: unknown } | undefined)?.existingListingId;
    this.dispatch({
      type: 'publishFailed',
      code,
      ...(typeof existing === 'string' ? { existingListingId: existing } : {}),
    });
    return false;
  }

  private refuse(problems: Problem[]): void {
    this.dispatch({ type: 'publishRefused', problems });
  }
}

const readyMediaId = ({ status, mediaId }: SellPhoto): string[] =>
  status === 'ready' && mediaId !== null ? [mediaId] : [];

const isSignedOut = (error: unknown) =>
  error instanceof PostError && error.code === 'UNAUTHENTICATED';

/** Chosen, but not made smaller yet, and the file itself cannot be kept. */
function withoutUnfinished(draft: Draft): Draft {
  const photos = draft.photos.filter(
    ({ blob, mediaId, source }) => blob !== null || mediaId !== null || Boolean(source),
  );
  // With a photo less, the seller has to look at it again before it goes online.
  const isComplete = photos.length === draft.photos.length;
  return { ...draft, photos, wantsPublish: draft.wantsPublish && isComplete };
}

function outcomeOf({ id, title, status, rejectionReason }: ListingState): Outcome {
  if (status !== 'active' && status !== 'pending_review' && status !== 'rejected') {
    throw new PostError('LISTING_STATE_INVALID');
  }
  return { id, title, status, rejectionReason };
}
