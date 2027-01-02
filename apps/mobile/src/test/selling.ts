import * as Manipulator from 'expo-image-manipulator';
import { addNetworkStateListener } from 'expo-network';

import { ApiError, NetworkError } from '@celis/api-client';
import type { Schemas } from '@celis/api-client';

import { api } from '../lib/api';
import { watchCellular } from '../lib/cellular';
import { storage } from '../lib/storage';

import * as fixtures from './listings';
import { disk, File, network } from './phone-files';

const IDS = {
  'c-phones': fixtures.idOf(101),
  'c-smart': fixtures.idOf(102),
  'c-tv': fixtures.idOf(103),
  'p-mogadishu': fixtures.idOf(104),
  'p-hargeisa': fixtures.idOf(105),
  'd-hodan': fixtures.idOf(106),
  'd-karaan': fixtures.idOf(107),
} as const;
/** What is sent to the API is checked, and real IDs are UUIDs. */
export const uuidOf = (id: keyof typeof IDS) => IDS[id];
const withUuids = <T>(value: T): T =>
  JSON.parse(
    JSON.stringify(value).replace(/"([cpd]-[a-z]+)"/g, (text, id: string) =>
      id in IDS ? `"${IDS[id as keyof typeof IDS]}"` : text,
    ),
  ) as T;
export const CATEGORIES = withUuids(fixtures.CATEGORIES);
export const LOCATIONS = withUuids(fixtures.LOCATIONS);

// ── The phone ────────────────────────────────────────────────────────────────

let chosen = 0;
/** A photo as the picker gives it: a copy in the cache. */
export function chosenPhoto(name = `photo ${String(++chosen)}`) {
  const uri = `file:///cache/ImagePicker/${name}.jpeg`;
  disk.set(uri, new TextEncoder().encode(name));
  return { uri, mimeType: 'image/jpeg', width: 4000, height: 3000 };
}

// eslint-disable-next-line @typescript-eslint/unbound-method -- a stand-in that has no `this`
const manipulate = jest.mocked(Manipulator.ImageManipulator.manipulate);
/** `bytesAt`: how large the small version becomes. Its content depends on the photo. */
export function makeCompressor(bytesAt: (quality: number, longEdge: number) => number = () => 20) {
  let count = 0;
  manipulate.mockImplementation(((uri: string, { maxWidth }: { maxWidth: number }) => ({
    renderAsync: () => {
      const original = disk.get(uri);
      if (!original) return Promise.reject(new Error('No such file'));
      return Promise.resolve({
        saveAsync: ({ compress }: { compress: number }) => {
          const small = new Uint8Array(bytesAt(compress, maxWidth));
          small.set(original.subarray(0, small.length));
          const saved = `file:///cache/ImageManipulator/${String(++count)}.webp`;
          disk.set(saved, small);
          return Promise.resolve({ uri: saved });
        },
      });
    },
  })) as unknown as typeof manipulate);
  return manipulate;
}

/** Mobile data or Wi-Fi, as the phone reports it. */
export function connectTo(type: 'CELLULAR' | 'WIFI') {
  const mock = jest.mocked(addNetworkStateListener);
  if (mock.mock.calls.length === 0) watchCellular();
  const listener = mock.mock.calls.at(-1)?.[0] as unknown as (state: object) => void;
  listener({ type, isConnected: true, isInternetReachable: true });
}

/** What is left of the app after it was killed: `restore` brings exactly that back. */
export function freezePhone() {
  const files = new Map(disk);
  const texts = storage
    .getAllKeys()
    .filter((key) => key.startsWith('draft') || key.startsWith('picking'))
    .map((key) => [key, storage.getString(key) ?? storage.getBoolean(key)] as const);
  return {
    restore: () => {
      disk.clear();
      for (const [uri, bytes] of files) disk.set(uri, bytes);
      for (const key of storage.getAllKeys()) {
        if (key.startsWith('draft') || key.startsWith('picking')) storage.remove(key);
      }
      for (const [key, value] of texts) if (value !== undefined) storage.set(key, value);
    },
  };
}

// ── The API ──────────────────────────────────────────────────────────────────

interface Options {
  path?: { id: string };
  body?: Record<string, unknown>;
  idempotencyKey?: string;
  query?: Record<string, unknown>;
}

export const ME = {
  id: 'user-1',
  displayName: 'Asha',
  avatarUrl: null,
  status: 'active',
  defaultCity: null,
  identities: [
    { type: 'phone', isPrimary: true, verifiedAt: '2026-01-01T00:00:00Z', maskedValue: '+252 61…' },
  ],
};

/** A small API with a memory: what was sent before the app was killed is still there after it. */
export function makeServer() {
  const listings = new Map<string, Schemas['ListingDetail']>();
  const created = new Map<string, string>();
  const media = new Map<string, { status: 'uploading' | 'ready'; sha256: string }>();
  const server = {
    me: ME as object,
    listings,
    media,
    isOnline: true,
    /** What publishing leads to. */
    publishAs: 'active' as 'active' | 'pending_review' | 'rejected',
    refusal: null as ApiError | null,
    request: jest.spyOn(api, 'request') as unknown as jest.Mock<
      Promise<unknown>,
      [string, Options?]
    >,
    calls: (operation: string) => server.request.mock.calls.filter(([name]) => name === operation),
  };
  const of = (id = '') => {
    const found = listings.get(id);
    if (!found) throw new ApiError(404, 'NOT_FOUND', '', undefined, undefined, undefined);
    return found;
  };
  const save = (id: string, change: Partial<Schemas['ListingDetail']>) => {
    const next = {
      ...(listings.get(id) ?? withUuids(fixtures.listing({ id, status: 'draft' }))),
      ...change,
    };
    listings.set(id, next);
    return next;
  };
  const mediaOf = (id = '') => ({
    id,
    status: media.get(id)?.status ?? 'uploading',
    rejectionReason: null,
    variants:
      media.get(id)?.status === 'ready' ? { card: { url: `https://media.test/${id}` } } : null,
  });
  const fields = (body: Record<string, unknown> = {}) => ({
    ...('title' in body ? { title: body.title as string } : {}),
  });

  const answer = (operation: string, { path, body, idempotencyKey = '', query }: Options) => {
    switch (operation) {
      case 'GET /v1/me':
        return server.me;
      case 'GET /v1/categories':
        return CATEGORIES;
      case 'GET /v1/locations':
        return LOCATIONS;
      case 'GET /v1/me/listings':
        return {
          listings: [...listings.values()].filter(({ status }) => status === query?.status),
          nextCursor: null,
        };
      case 'POST /v1/listings': {
        const id = created.get(idempotencyKey) ?? fixtures.idOf(created.size + 1);
        created.set(idempotencyKey, id);
        return save(id, fields(body));
      }
      case 'GET /v1/listings/{id}':
        return of(path?.id);
      case 'PATCH /v1/listings/{id}':
        of(path?.id);
        return save(path?.id ?? '', fields(body));
      case 'DELETE /v1/listings/{id}':
        listings.delete(of(path?.id).id);
        return undefined;
      case 'POST /v1/listings/{id}/publish':
        if (server.refusal) throw server.refusal;
        return save(of(path?.id).id, {
          status: server.publishAs,
          owner:
            server.publishAs === 'rejected'
              ? ({ rejectionReason: 'counterfeit' } as Schemas['ListingDetail']['owner'])
              : null,
        });
      case 'POST /v1/listings/{id}/mark-sold':
        return save(of(path?.id).id, { status: 'sold' });
      case 'POST /v1/listings/{id}/renew':
      case 'POST /v1/listings/{id}/bump':
        if (server.refusal) throw server.refusal;
        return of(path?.id);
      case 'POST /v1/media/upload-url': {
        const sha256 = body?.sha256 as string;
        const known = [...media].find(([, one]) => one.sha256 === sha256)?.[0];
        const mediaId = known ?? fixtures.idOf(200 + media.size);
        if (!known) media.set(mediaId, { status: 'uploading', sha256 });
        return {
          mediaId,
          status: media.get(mediaId)?.status,
          uploadUrl: `https://storage.test/${mediaId}`,
          headers: { 'content-type': 'image/webp' },
        };
      }
      case 'POST /v1/media/{id}/complete':
        media.set(path?.id ?? '', {
          sha256: media.get(path?.id ?? '')?.sha256 ?? '',
          status: 'ready',
        });
        return mediaOf(path?.id);
      case 'GET /v1/media/{id}':
        return mediaOf(path?.id);
      default:
        throw new Error(`The test server does not know ${operation}`);
    }
  };
  server.request.mockImplementation(
    (operation, options = {}) =>
      // What `answer` throws becomes a rejection.
      new Promise((resolve) => {
        if (!server.isOnline) throw new NetworkError('offline');
        resolve(answer(operation, options));
      }),
  );
  network.upload = () =>
    server.isOnline ? Promise.resolve(200) : Promise.reject(new Error('offline'));
  return Object.assign(server, { save });
}

export const filesLeft = () =>
  [...disk.keys()].filter((uri) => uri.startsWith('file:///documents/selling/'));
export { File };
