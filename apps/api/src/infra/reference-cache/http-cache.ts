import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { brotliCompress, gzip } from 'node:zlib';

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
  // Weak: one tag for all encodings of the same content.
  const etag = `W/"${createHash('sha256').update(json).digest('base64url').slice(0, 27)}"`;
  return { etag, json, gzip: gzipped, br };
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

/** Sends the body, or 304 when the client already has it. */
export function sendCachedBody(
  request: FastifyRequest,
  reply: FastifyReply,
  body: CachedBody,
): FastifyReply {
  const vary = reply.getHeader('vary');
  void reply
    .header('cache-control', REFERENCE_CACHE_CONTROL)
    .header('etag', body.etag)
    // Keep what CORS put there (Origin).
    .header('vary', vary === undefined ? 'Accept-Encoding' : `${String(vary)}, Accept-Encoding`);
  if (etagMatches(request.headers['if-none-match'], body.etag)) return reply.status(304).send();

  const encoding = negotiateEncoding(request.headers['accept-encoding']);
  if (encoding) void reply.header('content-encoding', encoding);
  return reply.type('application/json; charset=utf-8').send(body[encoding ?? 'json']);
}
