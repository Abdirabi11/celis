import { ApiError, NetworkError } from '@celis/api-client';
import { LostPhotoError, PostError, UploadError } from '@celis/selling/errors';

import { api } from '../lib/api';
import { disk, network } from '../test/phone-files';
import { chosenPhoto } from '../test/selling';

import { keepFile } from './files';
import { phoneApi, toPostError } from './phone-api';

const TICKET = {
  mediaId: 'm',
  status: 'uploading' as const,
  uploadUrl: 'https://storage.test/m',
  headers: { 'content-type': 'image/webp' },
};
const photo = () => keepFile(chosenPhoto('one').uri, 'image/webp');
const put = async (signal = new AbortController().signal, onProgress = jest.fn()) =>
  phoneApi.put(TICKET, await photo(), { signal, onProgress });
/** Like a real request: ends only when it is stopped. */
const hang = (signal?: AbortSignal) =>
  new Promise<number>((_resolve, reject) => {
    signal?.addEventListener('abort', () => {
      reject(new Error('aborted'));
    });
  });

afterEach(() => {
  jest.useRealTimers();
});

test('sends the file itself, with the headers that were signed', async () => {
  const upload = jest.fn<Promise<number>, Parameters<typeof network.upload>>(
    (_url, _bytes, options) => {
      options.onProgress?.({ bytesSent: 1, totalBytes: 4 });
      return Promise.resolve(200);
    },
  );
  network.upload = upload;
  const onProgress = jest.fn();
  await put(undefined, onProgress);
  expect(upload).toHaveBeenCalledWith(
    TICKET.uploadUrl,
    new TextEncoder().encode('one'),
    expect.objectContaining({ httpMethod: 'PUT', headers: TICKET.headers }),
  );
  expect(onProgress).toHaveBeenCalledWith(0.25);
});

test('tells a refusal from a broken connection', async () => {
  network.upload = () => Promise.resolve(403);
  await expect(put()).rejects.toEqual(new UploadError(403));
  network.upload = () => Promise.reject(new Error('reset'));
  await expect(put()).rejects.toEqual(new UploadError(null));
  const lost = await photo();
  disk.clear();
  await expect(
    phoneApi.put(TICKET, lost, { signal: new AbortController().signal, onProgress: jest.fn() }),
  ).rejects.toThrow(LostPhotoError);
});

test('gives up a connection that is silent for 30 seconds, and stops when asked', async () => {
  jest.useFakeTimers();
  network.upload = (_url, _bytes, { signal }) => hang(signal);
  const silent = expect(put()).rejects.toEqual(new UploadError(null));
  await jest.advanceTimersByTimeAsync(31_000);
  await silent;
  const controller = new AbortController();
  const stopped = expect(put(controller.signal)).rejects.toThrow(UploadError);
  await jest.advanceTimersByTimeAsync(0);
  controller.abort();
  await stopped;
});

test('translates errors: wait for the internet, sign in again, or explain', () => {
  const error = (status: number, code: string) =>
    new ApiError(status, code, '', { a: 1 }, undefined, 9);
  expect(toPostError(new NetworkError('offline'))).toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
  expect(toPostError(error(401, 'REFRESH_TOKEN_INVALID'))).toMatchObject({
    code: 'UNAUTHENTICATED',
  });
  expect(toPostError(error(200, 'UNKNOWN'))).toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
  expect(toPostError(error(409, 'DUPLICATE_LISTING'))).toMatchObject({
    code: 'DUPLICATE_LISTING',
    details: { a: 1 },
  });
  const bug = new TypeError('x');
  expect(toPostError(bug)).toBe(bug);
});

test('a listing is created with the key that it is repeated with', async () => {
  const request = jest.spyOn(api, 'request').mockRejectedValue(new NetworkError('offline'));
  await expect(phoneApi.create('key-1', {} as never)).rejects.toThrow(PostError);
  expect(request).toHaveBeenCalledWith('POST /v1/listings', {
    body: {},
    idempotencyKey: 'key-1',
  });
  request.mockRestore();
});
