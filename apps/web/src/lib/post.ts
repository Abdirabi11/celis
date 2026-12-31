/** An error answer of our own route handlers. Texts by code: useErrorText(). */
export class PostError extends Error {
  constructor(
    readonly code: string,
    /** How long to wait before the next try, when the API says so. */
    readonly retryAfterSec?: number,
    /** What exactly was wrong. Only some routes tell. */
    readonly details?: unknown,
  ) {
    super(code);
    this.name = 'PostError';
  }
}

/** The server tries for up to 30 seconds itself. A dead connection says nothing at all. */
const TIMEOUT_MS = 40_000;

/** Calls a route handler of this app from the browser. undefined: an answer without content. */
export async function postJson(path: `/api/${string}`, body: object = {}): Promise<unknown> {
  // Not AbortSignal.timeout: Chrome knows it since 103 only.
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, TIMEOUT_MS);
  try {
    let response: Response;
    let text: string;
    try {
      response = await fetch(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      // Here too the connection can break.
      text = await response.text();
    } catch {
      throw new PostError('SERVICE_UNAVAILABLE');
    }
    if (response.ok) {
      try {
        return text === '' ? undefined : (JSON.parse(text) as unknown);
      } catch {
        // The sign-in page of a Wi-Fi network, not our answer.
        throw new PostError('SERVICE_UNAVAILABLE');
      }
    }
    const { code, details } = errorIn(text);
    const retryAfter = Number(response.headers.get('retry-after') ?? Number.NaN);
    throw new PostError(
      code ?? 'INTERNAL_ERROR',
      Number.isFinite(retryAfter) ? retryAfter : undefined,
      details,
    );
  } finally {
    clearTimeout(timer);
  }
}

function errorIn(text: string): { code?: string; details?: unknown } {
  try {
    return (JSON.parse(text) as { error?: { code?: string; details?: unknown } }).error ?? {};
  } catch {
    return {}; // E.g. a page of the network's operator.
  }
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
