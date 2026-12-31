import { NextResponse } from 'next/server';
import { z } from 'zod';

import { ApiError, NetworkError } from '@celis/api-client';
import type { CelisClient } from '@celis/api-client';

import { createApi, describeError, toSession } from './api';
import { clearSession, deviceIdOf, readSession, writeSession } from './session';

import type { NextRequest } from 'next/server';

/** An answer of this app itself, not of the API. */
export class RouteError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
    this.name = 'RouteError';
  }
}

const failure = (status: number, code: string, headers?: HeadersInit, details?: unknown) =>
  NextResponse.json({ error: { code, details } }, { status, headers });

/** The session is over, whatever the cookie says. */
export const SESSION_OVER = new Set(['UNAUTHENTICATED', 'ACCOUNT_BANNED', 'ACCOUNT_SUSPENDED']);

/** SameSite=lax already keeps the cookies out of changes by other sites. This also stops them from
 * signing somebody in, and from other subdomains. */
export function isSameOrigin(request: NextRequest): boolean {
  const site = request.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin';
  const origin = request.headers.get('origin');
  if (!origin || !URL.canParse(origin)) return false;
  return new URL(origin).host === request.headers.get('host');
}

/** Turns errors into `{ error: { code } }`, with the details of the API where a page needs them. */
export async function answer(
  request: NextRequest,
  run: () => Promise<NextResponse>,
  { withDetails = false } = {},
): Promise<NextResponse> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof RouteError) return failure(error.status, error.code);
    if (error instanceof ApiError && error.status < 500) {
      const { status, code, retryAfterSec } = error;
      return failure(
        status,
        code,
        retryAfterSec === undefined ? undefined : { 'retry-after': String(retryAfterSec) },
        withDetails ? error.details : undefined,
      );
    }
    console.error('Request failed', { path: request.nextUrl.pathname, ...describeError(error) });
    if (error instanceof ApiError) return failure(503, error.code);
    if (error instanceof NetworkError) return failure(503, 'SERVICE_UNAVAILABLE');
    return failure(500, 'INTERNAL_ERROR');
  }
}

/** The body of a POST from this app's own pages. */
async function readBody<Schema extends z.ZodType>(
  request: NextRequest,
  schema: Schema,
): Promise<z.infer<Schema>> {
  if (!isSameOrigin(request)) throw new RouteError(403, 'FORBIDDEN');
  const text = await request.text();
  let input: unknown;
  try {
    input = text === '' ? {} : JSON.parse(text);
  } catch {
    throw new RouteError(400, 'VALIDATION_FAILED');
  }
  const body = schema.safeParse(input);
  if (!body.success) throw new RouteError(400, 'VALIDATION_FAILED');
  return body.data;
}

const toResponse = (result: unknown) =>
  result === undefined ? new NextResponse(null, { status: 204 }) : NextResponse.json(result);

interface Visitor {
  api: CelisClient;
  deviceId: string;
}

/** A POST by somebody who is not signed in. Answers with what `handle` returns. */
export function visitorPost<Schema extends z.ZodType, Context = unknown>(
  schema: Schema,
  handle: (visitor: Visitor, body: z.infer<Schema>, context: Context) => Promise<unknown>,
): (request: NextRequest, context: Context) => Promise<NextResponse> {
  return (request, context) =>
    answer(request, async () => {
      const body = await readBody(request, schema);
      const jar = new NextResponse();
      const visitor = visitorOf(request, jar);
      const response = toResponse(await handle(visitor, body, context));
      for (const cookie of jar.cookies.getAll()) response.cookies.set(cookie);
      return response;
    });
}

function visitorOf(request: NextRequest, response: NextResponse): Visitor {
  const deviceId = deviceIdOf({
    get: (name) => request.cookies.get(name),
    set: (name, value, options) => response.cookies.set(name, value, options),
  });
  const forwardedFor = request.headers.get('x-forwarded-for');
  return { deviceId, api: createApi({ deviceId, forwardedFor }) };
}

/** A sign-in: stores the tokens that `verify` gets. They never reach the browser's scripts. */
export function signInPost<Schema extends z.ZodType>(
  schema: Schema,
  verify: (
    visitor: Visitor,
    body: z.infer<Schema>,
  ) => Promise<Parameters<typeof toSession>[1] & { isNewUser: boolean }>,
): (request: NextRequest) => Promise<NextResponse> {
  return (request) =>
    answer(request, async () => {
      const body = await readBody(request, schema);
      const jar = new NextResponse();
      const visitor = visitorOf(request, jar);
      const tokens = await verify(visitor, body);
      const response = NextResponse.json({ isNewUser: tokens.isNewUser });
      for (const cookie of jar.cookies.getAll()) response.cookies.set(cookie);
      await writeSession(response.cookies, toSession(visitor.deviceId, tokens));
      return response;
    });
}

export type WithId = { params: Promise<{ id: string }> };
/** The ID in the address of a route handler. */
export async function idOf({ params }: WithId): Promise<string> {
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) throw new RouteError(404, 'NOT_FOUND');
  return id.data;
}

/** The API as the signed-in user. The proxy has renewed the tokens. */
export async function userApi(request: NextRequest): Promise<CelisClient> {
  const session = await readSession(request.cookies);
  if (!session) throw new RouteError(401, 'UNAUTHENTICATED');
  const { deviceId, accessToken } = session;
  const forwardedFor = request.headers.get('x-forwarded-for');
  return createApi({ deviceId, forwardedFor, accessToken });
}

/**
 * A POST by the signed-in user. Answers with what `handle` returns, and forgets the session when
 * the API says that it is over, or with `endsSession` once it worked.
 */
export function userPost<Schema extends z.ZodType, Context = unknown>(
  schema: Schema,
  handle: (api: CelisClient, body: z.infer<Schema>, context: Context) => Promise<unknown>,
  { endsSession = false, withDetails = false } = {},
): (request: NextRequest, context: Context) => Promise<NextResponse> {
  return (request, context) => {
    let isOver = false;
    const run = async () => {
      const body = await readBody(request, schema);
      try {
        const result = await handle(await userApi(request), body, context);
        isOver = endsSession;
        return toResponse(result);
      } catch (error) {
        isOver = error instanceof ApiError && SESSION_OVER.has(error.code);
        throw error;
      }
    };
    return answer(request, run, { withDetails }).then((response) => {
      if (isOver) clearSession(response.cookies);
      return response;
    });
  };
}
