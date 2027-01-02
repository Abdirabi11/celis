import { UploadType } from 'expo-file-system';

import { ApiError, NetworkError } from '@celis/api-client';
import type { ResponseOf } from '@celis/api-client';
import type { UploadContentType } from '@celis/contracts';
import type { ListingState, MediaState, SellingApi } from '@celis/selling/api';
import { LostPhotoError, PostError, UploadError } from '@celis/selling/errors';

import { api } from '../lib/api';

import { photoFile } from './files';

/** Without any progress for this long, the connection is dead even if nobody says so. */
const STALLED_MS = 30_000;

/** Errors in the words of the posting flow. */
export function toPostError(error: unknown): unknown {
  if (error instanceof NetworkError) return new PostError('SERVICE_UNAVAILABLE');
  if (!(error instanceof ApiError)) return error;
  // The session is over: the client has tried to renew it already.
  if (error.status === 401) return new PostError('UNAUTHENTICATED');
  // Not our API that answers, e.g. the sign-in page of a Wi-Fi network.
  if (error.code === 'UNKNOWN') return new PostError('SERVICE_UNAVAILABLE');
  return new PostError(error.code, error.retryAfterSec, error.details);
}

async function ask<T>(request: Promise<T>): Promise<T> {
  try {
    return await request;
  } catch (error) {
    throw toPostError(error);
  }
}

const toListingState = (listing: ResponseOf<'PATCH /v1/listings/{id}'>): ListingState => ({
  id: listing.id,
  status: listing.status,
  title: listing.title,
  updatedAt: listing.updatedAt,
  rejectionReason: listing.owner?.rejectionReason ?? null,
});
const toMediaState = (media: ResponseOf<'GET /v1/media/{id}'>): MediaState => ({
  id: media.id,
  status: media.status,
  rejectionReason: media.rejectionReason,
  url: media.variants?.card.url ?? null,
});

/** From the file itself: the photo never passes through JavaScript. */
const put: SellingApi['put'] = async (ticket, photo, { onProgress, signal }) => {
  // Removed while it waited for its turn.
  if (signal.aborted) throw new UploadError(null);
  const file = photoFile(photo);
  if (!file.exists) throw new LostPhotoError();
  const controller = new AbortController();
  const stop = () => {
    controller.abort();
  };
  let timer = setTimeout(stop, STALLED_MS);
  signal.addEventListener('abort', stop);
  let status: number | null = null;
  try {
    ({ status } = await file.upload(ticket.uploadUrl ?? '', {
      httpMethod: 'PUT',
      uploadType: UploadType.BINARY_CONTENT,
      headers: ticket.headers,
      signal: controller.signal,
      onProgress: ({ bytesSent, totalBytes }) => {
        clearTimeout(timer);
        timer = setTimeout(stop, STALLED_MS);
        onProgress(totalBytes > 0 ? bytesSent / totalBytes : 0);
      },
    }));
  } catch {
    // No answer.
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
  if (status === null || status < 200 || status >= 300) throw new UploadError(status);
};

export const phoneApi: SellingApi = {
  create: async (idempotencyKey, body) =>
    toListingState(await ask(api.request('POST /v1/listings', { body, idempotencyKey }))),
  update: async (id, body) =>
    toListingState(await ask(api.request('PATCH /v1/listings/{id}', { path: { id }, body }))),
  publish: async (id) =>
    toListingState(await ask(api.request('POST /v1/listings/{id}/publish', { path: { id } }))),
  get: async (id) =>
    toListingState(await ask(api.request('GET /v1/listings/{id}', { path: { id } }))),
  remove: async (id) => {
    await ask(api.request('DELETE /v1/listings/{id}', { path: { id } }));
  },
  uploadUrl: ({ contentType, bytes, sha256 }) =>
    ask(
      api.request('POST /v1/media/upload-url', {
        body: { kind: 'listing', contentType: contentType as UploadContentType, bytes, sha256 },
      }),
    ),
  put,
  complete: async (id) =>
    toMediaState(await ask(api.request('POST /v1/media/{id}/complete', { path: { id } }))),
  media: async (id) => toMediaState(await ask(api.request('GET /v1/media/{id}', { path: { id } }))),
};
