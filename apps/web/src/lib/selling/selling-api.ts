import type { ListingState, MediaState, SellingApi, UploadTicket } from '@celis/selling/api';
import { UploadError } from '@celis/selling/errors';

import { postJson } from '@/lib/post';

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
    // In a browser, a photo is always a Blob.
    request.send(file as Blob);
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
