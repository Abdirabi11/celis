# @celis/api-client

Typed client of the Celis API for the web app, the admin and the mobile app. It only needs `fetch`, and
avoids what React Native lacks (`URLSearchParams`, `AbortSignal.any`, `crypto.randomUUID`).

```ts
import { ApiError, createClient } from '@celis/api-client';

const api = createClient({
  baseUrl: 'https://api.example.com',
  deviceId: () => storage.deviceId,
  appVersion: 'android/1.4.0', // only the mobile app
  auth: {
    getAccessToken: () => storage.accessToken,
    refresh: async () => {
      try {
        const session = await api.request('POST /v1/auth/refresh', {
          auth: false,
          body: { refreshToken: storage.refreshToken, deviceId: storage.deviceId },
        });
        await storage.save(session); // both tokens, before anything else
        return session.accessToken;
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null; // signed out
        throw error; // offline: the session is still good
      }
    },
  },
});

const page = await api.request('GET /v1/listings', { query: { city: 'mogadishu', limit: 20 } });
const listing = await api.request('GET /v1/listings/{id}', { path: { id: page.listings[0].id } });
```

- **Operations** are named as in the [API docs](../../docs/api/README.md); path, query, body and answer are typed.
- **Expired access tokens** are refreshed once for all waiting requests, which are then repeated.
- **Errors:** `ApiError` (the API said no: decide by `code`) or `NetworkError` (`offline` or `timeout`).
- **Retries:** up to 3 tries with growing pauses, only for `GET`, `DELETE` and creations with an
  `Idempotency-Key`, after network errors, 429, 502, 503 and 504. `Retry-After` is respected; when it is
  longer than 10 seconds, the error is thrown at once.
- **Idempotency-Key** is set automatically. To continue after the app was closed, store a key of your own
  with the draft and pass it as `idempotencyKey`.

## When the API changes

```sh
pnpm --filter @celis/api openapi:export
pnpm --filter @celis/api-client generate   # writes src/generated
```

A test fails while the generated files do not match `apps/api/openapi.json`.
