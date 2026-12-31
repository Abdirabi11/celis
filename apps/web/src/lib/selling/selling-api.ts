import { postJson, PostError } from '@/lib/post';

import type { ListingBody } from './form';

/** What the routes in app/api/account/listings answer with: the parts of a listing that change. */
export interface ListingState {
  id: string;
  status: 'draft' | 'pending_review' | 'active' | 'rejected' | 'sold' | 'expired' | 'removed';
  title: string;
  updatedAt: string;
  rejectionReason: string | null;
}
export interface MediaState {
  id: string;
  status: 'uploading' | 'processing' | 'ready' | 'rejected';
  rejectionReason: string | null;
  url: string | null;
}
export interface UploadTicket {
  mediaId: string;
  status: 'uploading' | 'processing' | 'ready';
  uploadUrl: string | null;
  headers: Record<string, string>;
}

export interface SellingApi {
  create: (key: string, listing: ListingBody) => Promise<ListingState>;
  update: (id: string, changes: Partial<ListingBody>) => Promise<ListingState>;
  publish: (id: string) => Promise<ListingState>;
  get: (id: string) => Promise<ListingState>;
  remove: (id: string) => Promise<void>;
  uploadUrl: (file: {
    contentType: string;
    bytes: number;
    sha256: string;
  }) => Promise<UploadTicket>;
  /** Straight to the storage. Rejects with an UploadError. */
  put: (
    ticket: UploadTicket,
    file: Blob,
    options: { onProgress: (share: number) => void; signal: AbortSignal },
  ) => Promise<void>;
  complete: (mediaId: string) => Promise<MediaState>;
  media: (mediaId: string) => Promise<MediaState>;
}

export class UploadError extends Error {
  /** null: there was no answer. */
  constructor(readonly status: number | null) {
    super(`Upload failed: ${String(status)}`);
    this.name = 'UploadError';
  }
}

/** Without any progress for this long, the connection is dead even if nobody says so. */
const STALLED_MS = 30_000;

/** Not fetch: only XMLHttpRequest tells how much has been sent. */
const put: SellingApi['put'] = (ticket, file, { onProgress, signal }) =>
  new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    let timer: ReturnType<typeof setTimeout>;
    const watch = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        request.abort();
      }, STALLED_MS);
    };
    const abort = () => {
      request.abort();
    };
    const fail = (status: number | null) => {
      reject(new UploadError(status));
    };
    request.open('PUT', ticket.uploadUrl ?? '');
    for (const [name, value] of Object.entries(ticket.headers))
      request.setRequestHeader(name, value);
    request.upload.onprogress = ({ loaded, total }) => {
      watch();
      onProgress(total > 0 ? loaded / total : 0);
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) resolve();
      else fail(request.status);
    };
    request.onerror = request.onabort = () => {
      fail(null);
    };
    request.onloadend = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
    };
    signal.addEventListener('abort', abort);
    watch();
    request.send(file);
  });

const LISTINGS = '/api/account/listings';
const MEDIA = '/api/account/media';

export const browserApi: SellingApi = {
  create: (idempotencyKey, listing) =>
    postJson(LISTINGS, { idempotencyKey, listing }) as Promise<ListingState>,
  update: (id, changes) => postJson(`${LISTINGS}/${id}/update`, changes) as Promise<ListingState>,
  publish: (id) => postJson(`${LISTINGS}/${id}/publish`) as Promise<ListingState>,
  get: (id) => postJson(`${LISTINGS}/${id}/state`) as Promise<ListingState>,
  remove: async (id) => {
    await postJson(`${LISTINGS}/${id}/delete`);
  },
  uploadUrl: (file) => postJson(`${MEDIA}/upload-url`, file) as Promise<UploadTicket>,
  put,
  complete: (id) => postJson(`${MEDIA}/${id}/complete`) as Promise<MediaState>,
  media: (id) => postJson(`${MEDIA}/${id}/state`) as Promise<MediaState>,
};

const NO_ANSWER = new Set(['SERVICE_UNAVAILABLE', 'INTERNAL_ERROR', 'IDEMPOTENCY_IN_PROGRESS']);
/** Nothing is wrong with the request: the same one may work later. */
export const isTemporary = (error: unknown): boolean =>
  (error instanceof PostError && NO_ANSWER.has(error.code)) ||
  (error instanceof UploadError && (error.status === null || error.status >= 500));
