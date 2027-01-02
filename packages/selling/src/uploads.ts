import {
  isTemporary,
  LostPhotoError,
  UploadError,
  PostError,
  UnreadablePhotoError,
} from './errors.js';
import { limiter } from './limiter.js';

import type { MediaState, SellingApi } from './api.js';
import type { PhotoError, SellPhoto } from './machine.js';
import type { Pauses } from './pause.js';
import type { Compressor, PhotoFile } from './photos.js';

export const MAX_PARALLEL_UPLOADS = 3;
/** Tries after answers that should not happen, such as an upload address that has expired. */
const MAX_REFUSALS = 4;
const POLL_MS = 1_000;
const MAX_POLL_MS = 5_000;

interface Options {
  api: SellingApi;
  compressor: Compressor;
  pauses: Pauses;
  update: (id: string, change: Partial<SellPhoto>) => void;
  /** The same photo is there already. */
  isDuplicate: (id: string, sha256: string) => boolean;
  onDuplicate: (id: string) => void;
  onSignedOut: () => void;
  /** How many photos may be on their way at once, e.g. fewer on mobile data. */
  maxParallel?: (() => number) | undefined;
  /** Resolves when photos may be sent, e.g. once the seller has allowed it on mobile data. */
  maySend?: ((signal: AbortSignal) => Promise<void>) | undefined;
}

/**
 * Brings photos to the server, each by itself (blueprint §3.4 steps 1–4). A broken connection is
 * never an error: the photo waits and goes on. After a reload it is announced again with its hash, and
 * the API answers where it stands.
 */
export class Uploads {
  /** A decoded photo needs about 50 MB: one at a time on a phone with 2 GB. */
  private readonly compressing = limiter(() => 1);
  private readonly sending = limiter(() => this.options.maxParallel?.() ?? MAX_PARALLEL_UPLOADS);
  private readonly running = new Map<string, AbortController>();

  constructor(private readonly options: Options) {}

  /** A file that the seller chose. */
  add(id: string, file: PhotoFile): void {
    this.start(id, async (signal) => {
      const { compressor, update, isDuplicate, onDuplicate } = this.options;
      const photo = await this.compressing(() =>
        signal.aborted ? Promise.resolve(null) : compressor.compress(file),
      );
      if (signal.aborted || !photo) return;
      if (isDuplicate(id, photo.sha256)) {
        onDuplicate(id);
        return;
      }
      update(id, { ...photo, status: 'queued', source: null });
      await this.upload(id, photo.blob, photo.sha256, signal);
    });
  }

  /** A photo that was compressed before: after a reload, or to try again. */
  resume({ id, blob, sha256, source }: SellPhoto): void {
    if (this.running.has(id)) return;
    if (!blob || !sha256) {
      // Stopped before the small version was ready.
      if (!source) return;
      this.options.update(id, { status: 'preparing', error: null });
      this.add(id, source);
      return;
    }
    this.options.update(id, { status: 'queued', progress: 0, error: null, mediaId: null });
    this.start(id, (signal) => this.upload(id, blob, sha256, signal));
  }

  cancel(id: string): void {
    this.running.get(id)?.abort();
    this.running.delete(id);
  }

  close(): void {
    for (const id of [...this.running.keys()]) this.cancel(id);
  }

  private start(id: string, run: (signal: AbortSignal) => Promise<void>): void {
    const controller = new AbortController();
    this.running.set(id, controller);
    run(controller.signal)
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof PostError && error.code === 'UNAUTHENTICATED') {
          this.options.update(id, { status: 'waiting' });
          this.options.onSignedOut();
          return;
        }
        this.options.update(id, { status: 'failed', error: reasonOf(error) });
      })
      .finally(() => {
        if (this.running.get(id) === controller) this.running.delete(id);
      });
  }

  private async upload(id: string, blob: PhotoFile, sha256: string, signal: AbortSignal) {
    const { update } = this.options;
    let media: MediaState | null = null;
    let refusals = 0;
    while (!media && !signal.aborted) {
      try {
        await this.options.maySend?.(signal);
        media = await this.sending(() => this.send(id, blob, sha256, signal));
      } catch (error) {
        if (isOver(signal)) return;
        const isOffline = isTemporary(error);
        if (!isOffline && (!mayRepeat(error) || ++refusals >= MAX_REFUSALS)) throw error;
        update(id, { status: 'waiting', progress: 0 });
        await this.options.pauses.after(this.nextTry(id));
      }
    }
    this.tries.delete(id);
    if (media && !isOver(signal)) await this.follow(id, media, signal);
  }

  private readonly tries = new Map<string, number>();
  private nextTry(id: string): number {
    const tries = (this.tries.get(id) ?? 0) + 1;
    this.tries.set(id, tries);
    return tries;
  }

  private async send(id: string, blob: PhotoFile, sha256: string, signal: AbortSignal) {
    if (isOver(signal)) return null;
    const { api, update } = this.options;
    update(id, { status: 'uploading', progress: 0 });
    const ticket = await api.uploadUrl({ contentType: blob.type, bytes: blob.size, sha256 });
    if (isOver(signal)) return null;
    if (ticket.status === 'uploading') {
      await api.put(ticket, blob, {
        signal,
        onProgress: (progress) => {
          this.tries.delete(id);
          update(id, { progress });
        },
      });
    }
    // Also when the API had it already: repeating the call repairs what was interrupted.
    return api.complete(ticket.mediaId);
  }

  /** Until the server has made its sizes, or refused the photo. */
  private async follow(id: string, first: MediaState, signal: AbortSignal) {
    const { api, pauses, update } = this.options;
    let media = first;
    for (let wait = POLL_MS; !signal.aborted; wait = Math.min(wait * 1.5, MAX_POLL_MS)) {
      if (media.status === 'ready') {
        update(id, { status: 'ready', progress: 1, mediaId: media.id, url: media.url });
        return;
      }
      if (media.status === 'rejected') {
        update(id, { status: 'failed', error: rejectionOf(media.rejectionReason) });
        return;
      }
      update(id, { status: 'processing', progress: 1 });
      await pauses.of(wait);
      if (isOver(signal)) return;
      media = await api.media(media.id).catch((error: unknown) => {
        if (isTemporary(error)) return media;
        throw error;
      });
    }
  }
}

/** A function, because it changes while we wait, which TypeScript does not expect of a property. */
const isOver = (signal: AbortSignal): boolean => signal.aborted;

/** The address has expired, or the file did not arrive as announced: a new address helps. */
const mayRepeat = (error: unknown) =>
  error instanceof UploadError ||
  (error instanceof PostError &&
    ['MEDIA_NOT_UPLOADED', 'MEDIA_SIZE_MISMATCH', 'NOT_FOUND', 'CONFLICT'].includes(error.code));

function reasonOf(error: unknown): PhotoError {
  if (error instanceof UnreadablePhotoError) return 'unreadable';
  if (error instanceof LostPhotoError) return 'gone';
  if (error instanceof PostError && error.code === 'RATE_LIMITED') return 'dailyLimit';
  return 'failed';
}

function rejectionOf(reason: string | null): PhotoError {
  if (reason === 'unsafe' || reason === 'too_many_pixels') return reason;
  return reason === 'not_an_image' || reason === 'unreadable' ? 'unreadable' : 'failed';
}
