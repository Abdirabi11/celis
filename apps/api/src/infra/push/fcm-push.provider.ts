import { SignJWT } from 'jose';

import { PushProvider, PushSendError } from './push-provider.js';

import type { ServiceAccount } from '../../config/service-account.js';
import type { PushMessage } from './push-provider.js';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
/** Renewed this long before it ends. */
const TOKEN_MARGIN_MS = 5 * 60_000;

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

interface FcmErrorBody {
  error?: {
    message?: string;
    details?: { errorCode?: string; fieldViolations?: { field?: string }[] }[];
  };
}

/** Firebase Cloud Messaging, HTTP v1. Reaches Android, iOS (through APNs) and browsers. */
export class FcmPushProvider extends PushProvider {
  private access: { token: Promise<string>; renewAt: number } | undefined;

  constructor(
    private readonly options: ServiceAccount & { timeoutMs: number },
    private readonly fetchImpl: FetchLike = fetch,
  ) {
    super();
  }

  async send(message: PushMessage): Promise<void> {
    let response = await this.post(message);
    if (response.status === 401) {
      // Google can end an access token early.
      this.access = undefined;
      await response.arrayBuffer().catch(() => undefined);
      response = await this.post(message);
    }
    if (response.ok) {
      await response.arrayBuffer().catch(() => undefined);
      return;
    }
    const body = (await response.json().catch(() => undefined)) as FcmErrorBody | undefined;
    throw toError(response.status, body);
  }

  private async post(message: PushMessage): Promise<Response> {
    const token = await this.accessToken();
    return this.request(
      `https://fcm.googleapis.com/v1/projects/${this.options.projectId}/messages:send`,
      {
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ message: toFcm(message) }),
      },
    );
  }

  /** One request for a token, however many messages wait for it. */
  private accessToken(): Promise<string> {
    const { access } = this;
    if (access && Date.now() < access.renewAt) return access.token;
    const next: { token: Promise<string>; renewAt: number } = {
      token: this.requestAccessToken().then(({ token, renewAt }) => {
        next.renewAt = renewAt;
        return token;
      }),
      renewAt: Infinity,
    };
    next.token.catch(() => {
      // Ask again next time.
      if (this.access === next) this.access = undefined;
    });
    this.access = next;
    return next.token;
  }

  private async requestAccessToken(): Promise<{ token: string; renewAt: number }> {
    const { clientEmail, privateKey } = this.options;
    const assertion = await new SignJWT({ scope: SCOPE })
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
      .setIssuer(clientEmail)
      .setAudience(TOKEN_URL)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);
    const response = await this.request(TOKEN_URL, {
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }).toString(),
    });
    const body = (await response.json().catch(() => undefined)) as
      { access_token?: unknown; expires_in?: unknown } | undefined;
    if (!response.ok || typeof body?.access_token !== 'string') {
      // Also for a wrong key: somebody will fix it, and the messages should still arrive.
      throw new PushSendError('retry', `Google sign-in failed: HTTP ${String(response.status)}`);
    }
    const lifetimeMs = (typeof body.expires_in === 'number' ? body.expires_in : 3600) * 1000;
    return { token: body.access_token, renewAt: Date.now() + lifetimeMs - TOKEN_MARGIN_MS };
  }

  private async request(url: string, init: RequestInit): Promise<Response> {
    try {
      return await this.fetchImpl(url, {
        ...init,
        method: 'POST',
        signal: AbortSignal.timeout(this.options.timeoutMs),
      });
    } catch (error) {
      // Only the error's class: messages may quote the request.
      const name = error instanceof Error ? error.name : 'unknown error';
      throw new PushSendError('retry', `request failed (${name})`);
    }
  }
}

function toFcm(message: PushMessage) {
  const { token, title, body, data, webUrl, tag, isUrgent, ttlSec } = message;
  return {
    token,
    notification: { title, body },
    data,
    android: {
      priority: isUrgent ? 'HIGH' : 'NORMAL',
      ttl: `${String(ttlSec)}s`,
      notification: { tag },
    },
    apns: {
      headers: {
        'apns-priority': isUrgent ? '10' : '5',
        'apns-expiration': String(Math.floor(Date.now() / 1000) + ttlSec),
        'apns-collapse-id': tag,
      },
      payload: { aps: { sound: 'default' } },
    },
    webpush: {
      headers: { TTL: String(ttlSec) },
      notification: { tag },
      ...(webUrl.startsWith('https://') ? { fcm_options: { link: webUrl } } : {}),
    },
  };
}

/** https://firebase.google.com/docs/cloud-messaging/error-codes */
function toError(status: number, body: FcmErrorBody | undefined): PushSendError {
  const details = body?.error?.details ?? [];
  const code = details.find((detail) => detail.errorCode !== undefined)?.errorCode;
  const summary = `FCM: HTTP ${String(status)}${code === undefined ? '' : ` ${code}`}`;
  // INVALID_ARGUMENT can also be our mistake: only then keep the token.
  const isTokenMalformed =
    status === 400 &&
    (details.some((detail) => detail.fieldViolations?.some((v) => v.field === 'message.token')) ||
      /registration token/i.test(body?.error?.message ?? ''));
  if (code === 'UNREGISTERED' || code === 'SENDER_ID_MISMATCH' || isTokenMalformed) {
    return new PushSendError('invalid_token', summary);
  }
  const mayWorkLater = status === 401 || status === 408 || status === 429 || status >= 500;
  return new PushSendError(mayWorkLater ? 'retry' : 'rejected', summary);
}
