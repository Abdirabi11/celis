/** An error answer of our own route handlers. Texts by code: useErrorText(). */
export class PostError extends Error {
  constructor(
    readonly code: string,
    /** How long to wait before the next try, when the API says so. */
    readonly retryAfterSec?: number,
  ) {
    super(code);
    this.name = 'PostError';
  }
}

/** Calls a route handler of this app from the browser. undefined: an answer without content. */
export async function postJson(path: `/api/${string}`, body: object = {}): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new PostError('SERVICE_UNAVAILABLE');
  }
  if (response.status === 204) return undefined;
  if (response.ok) return response.json();
  const answer = (await response.json().catch(() => null)) as { error?: { code?: string } } | null;
  const retryAfter = Number(response.headers.get('retry-after') ?? Number.NaN);
  throw new PostError(
    answer?.error?.code ?? 'INTERNAL_ERROR',
    Number.isFinite(retryAfter) ? retryAfter : undefined,
  );
}

/** `postJson` for somebody who is signed in. Leads to the sign-in page when that is over. */
export async function postAsUser(
  path: `/api/account/${string}`,
  body: object,
  loginHref: string,
): Promise<unknown> {
  try {
    return await postJson(path, body);
  } catch (error) {
    if (error instanceof PostError && error.code === 'UNAUTHENTICATED') goTo(loginHref);
    throw error;
  }
}

/** A whole new page load: nothing of the old session stays in memory. */
export const goTo = (path: string) => {
  window.location.assign(path);
};
