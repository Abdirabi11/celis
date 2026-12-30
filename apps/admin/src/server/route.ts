import { NextResponse } from 'next/server';
import { z } from 'zod';

import { ApiError, NetworkError } from '@celis/api-client';
import type { CelisClient } from '@celis/api-client';

import { createApi, describeError } from './api';
import { readSession } from './session';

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
  NextResponse.json(
    { error: { code, ...(details === undefined ? {} : { details }) } },
    { status, headers },
  );

/** What is in the way, or which field is wrong. Details of other answers stay on the server. */
const EXPLAINED = new Set(['CONFLICT', 'ATTRIBUTE_IN_USE', 'VALIDATION_FAILED']);

/** SameSite=strict already keeps the cookies out of requests by other sites. This also stops them from
 * signing somebody in, and from other subdomains. */
function isSameOrigin(request: NextRequest): boolean {
  const site = request.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin';
  const origin = request.headers.get('origin');
  if (!origin || !URL.canParse(origin)) return false;
  return new URL(origin).host === request.headers.get('host');
}

/** Turns errors into `{ error: { code, details? } }`. */
async function answer(
  request: NextRequest,
  run: () => Promise<NextResponse>,
): Promise<NextResponse> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof RouteError) return failure(error.status, error.code);
    if (error instanceof ApiError && error.status < 500) {
      const { status, code, retryAfterSec, details } = error;
      return failure(
        status,
        code,
        retryAfterSec === undefined ? undefined : { 'retry-after': String(retryAfterSec) },
        EXPLAINED.has(code) ? details : undefined,
      );
    }
    console.error('Request failed', {
      path: request.nextUrl.pathname,
      ...describeError(error),
    });
    if (error instanceof ApiError || error instanceof NetworkError) {
      const code = error instanceof ApiError ? error.code : 'SERVICE_UNAVAILABLE';
      return failure(503, code);
    }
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

/** A POST handler: checks the origin and the body. */
export function post<Schema extends z.ZodType>(
  schema: Schema,
  handle: (body: z.infer<Schema>, request: NextRequest) => Promise<NextResponse>,
): (request: NextRequest) => Promise<NextResponse> {
  return (request) => answer(request, async () => handle(await readBody(request, schema), request));
}

interface WithId {
  params: Promise<{ id: string }>;
}
const IdSchema = z.uuid();
async function idOf({ params }: WithId): Promise<string> {
  const id = IdSchema.safeParse((await params).id);
  if (!id.success) throw new RouteError(404, 'NOT_FOUND');
  return id.data;
}

/** The API as the signed-in staff member. The proxy has checked the session and renewed its tokens. */
export async function staffApi(request: NextRequest): Promise<CelisClient> {
  const session = await readSession(request.cookies);
  if (!session) throw new RouteError(401, 'UNAUTHENTICATED');
  const { deviceId, accessToken } = session;
  const forwardedFor = request.headers.get('x-forwarded-for');
  return createApi({ deviceId, forwardedFor, accessToken });
}

const toResponse = (result: unknown) =>
  result === undefined ? new NextResponse(null, { status: 204 }) : NextResponse.json(result);

/** A change to the thing with the ID in the path. Answers with what `handle` returns. */
export function staffPost<Schema extends z.ZodType>(
  schema: Schema,
  handle: (api: CelisClient, id: string, body: z.infer<Schema>) => Promise<unknown>,
): (request: NextRequest, context: WithId) => Promise<NextResponse> {
  return (request, context) =>
    answer(request, async () => {
      const body = await readBody(request, schema);
      return toResponse(await handle(await staffApi(request), await idOf(context), body));
    });
}

/** Something new, or an action that is not about one thing. */
export function staffPostNew<Schema extends z.ZodType>(
  schema: Schema,
  handle: (api: CelisClient, body: z.infer<Schema>) => Promise<unknown>,
): (request: NextRequest) => Promise<NextResponse> {
  return post(schema, async (body, request) =>
    toResponse(await handle(await staffApi(request), body)),
  );
}

export const staffGet =
  (handle: (api: CelisClient, request: NextRequest) => Promise<unknown>) =>
  (request: NextRequest): Promise<NextResponse> =>
    answer(request, async () => toResponse(await handle(await staffApi(request), request)));

export const staffGetById =
  (handle: (api: CelisClient, id: string, request: NextRequest) => Promise<unknown>) =>
  (request: NextRequest, context: WithId): Promise<NextResponse> =>
    answer(request, async () =>
      toResponse(await handle(await staffApi(request), await idOf(context), request)),
    );
