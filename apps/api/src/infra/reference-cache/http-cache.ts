import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

import type { FastifyReply, FastifyRequest } from 'fastify';

const gzipAsync = promisify(gzip);
const brotliAsync = promisify(brotliCompress);

/** Browsers and the CDN reuse a copy for an hour, then for a day while refetching. */
export const REFERENCE_CACHE_CONTROL = 'public, max-age=3600, stale-while-revalidate=86400';

/** A response body, serialised and compressed once, then sent many times. */
export interface CachedBody {
  etag: string;
  json: Buffer;
  gzip: Buffer;
  br: Buffer;
}

export async function createCachedBody(data: unknown): Promise<CachedBody> {
  const json = Buffer.from(JSON.stringify(data));
  const [gzipped, br] = await Promise.all([gzipAsync(json, { level: 9 }), brotliAsync(json)]);
  return { etag: etagOf(json), json, gzip: gzipped, br };
}

/** Weak: one tag for all encodings of the same content. */
function etagOf(json: Buffer): string {
  return `W/"${createHash('sha256').update(json).digest('base64url').slice(0, 27)}"`;
}

/** RFC 9110 §13.1.2: weak comparison against a list of tags, or `*`. */
export function etagMatches(ifNoneMatch: string | undefined, etag: string): boolean {
  if (ifNoneMatch === undefined) return false;
  if (ifNoneMatch.trim() === '*') return true;
  const opaque = (tag: string) => tag.trim().replace(/^W\//, '');
  return ifNoneMatch.split(',').some((tag) => opaque(tag) === opaque(etag));
}

/** The best encoding the client accepts; null = uncompressed. */
export function negotiateEncoding(acceptEncoding: string | undefined): 'br' | 'gzip' | null {
  const accepted = new Set<string>();
  for (const part of (acceptEncoding ?? '').toLowerCase().split(',')) {
    const [name = '', ...params] = part.split(';').map((piece) => piece.trim());
    const refused = params.some((param) => /^q=0(\.0*)?$/.test(param));
    if (!refused) accepted.add(name);
  }
  if (accepted.has('br')) return 'br';
  return accepted.has('gzip') ? 'gzip' : null;
}

/**
 * Compresses and sends JSON built for this one request, or answers 304. Clients
 * may keep a copy but must ask each time, so results are never out of date.
 * `personal`: the answer depends on who is signed in, so only their own device may keep it.
 */
export async function sendFreshJson(
  request: FastifyRequest,
  reply: FastifyReply,
  data: unknown,
  { personal = false }: { personal?: boolean } = {},
): Promise<void> {
  const json = Buffer.from(JSON.stringify(data));
  const encoding = negotiateEncoding(request.headers['accept-encoding']);
  const body =
    encoding === 'br'
      ? await brotliAsync(json, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } })
      : encoding === 'gzip'
        ? await gzipAsync(json)
        : json;
  void reply.header('vary', withVary(reply, 'Authorization'));
  send(request, reply, personal ? 'private, no-cache' : 'public, no-cache', {
    etag: etagOf(json),
    body,
    encoding,
  });
}

/** Sends the body, or 304 when the client already has it. */
export function sendCachedBody(
  request: FastifyRequest,
  reply: FastifyReply,
  body: CachedBody,
): FastifyReply {
  const encoding = negotiateEncoding(request.headers['accept-encoding']);
  return send(request, reply, REFERENCE_CACHE_CONTROL, {
    etag: body.etag,
    body: body[encoding ?? 'json'],
    encoding,
  });
}

/** Keeps what CORS put there (Origin). */
function withVary(reply: FastifyReply, header: string): string {
  const vary = reply.getHeader('vary');
  return vary === undefined ? header : `${String(vary)}, ${header}`;
}

function send(
  request: FastifyRequest,
  reply: FastifyReply,
  cacheControl: string,
  { etag, body, encoding }: { etag: string; body: Buffer; encoding: 'br' | 'gzip' | null },
): FastifyReply {
  void reply
    .header('cache-control', cacheControl)
    .header('etag', etag)
    .header('vary', withVary(reply, 'Accept-Encoding'));
  if (etagMatches(request.headers['if-none-match'], etag)) return reply.status(304).send();

  if (encoding) void reply.header('content-encoding', encoding);
  return reply.type('application/json; charset=utf-8').send(body);
}
