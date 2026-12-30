/** An error answer of our own route handlers. Texts by code: errorText(). */
export class PostError extends Error {
  constructor(
    readonly code: string,
    /** Only for some codes: see EXPLAINED in server/route.ts. */
    readonly details?: unknown,
  ) {
    super(code);
    this.name = 'PostError';
  }
}

/** Calls a route handler of this app from the browser. undefined: an answer without content. */
export const postJson = (path: `/api/${string}`, body: object = {}): Promise<unknown> =>
  send(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

export const getJson = (path: `/api/${string}`): Promise<unknown> => send(path, {});

async function send(path: string, init: RequestInit): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new PostError('SERVICE_UNAVAILABLE');
  }
  if (response.status === 204) return undefined;
  if (response.ok) return response.json();
  const answer = (await response.json().catch(() => null)) as {
    error?: { code?: string; details?: unknown };
  } | null;
  throw new PostError(answer?.error?.code ?? 'INTERNAL_ERROR', answer?.error?.details);
}
