# @celis/admin

The staff app: Next.js (App Router), Tailwind and shadcn/ui. Decisions:
[ADR-0014](../../docs/decisions/ADR-0014-admin-app-shell.md) (shell, sign-in),
[ADR-0015](../../docs/decisions/ADR-0015-moderation-ui.md) (moderation),
[ADR-0016](../../docs/decisions/ADR-0016-catalog-config-metrics.md) (catalog, settings, metrics).

## Start

1. `apps/api/.env` needs `TOTP_ENCRYPTION_KEY` (from `pnpm --filter @celis/api auth:keygen`; take only
   this line if you have the others) and `SEED_ADMIN_PHONE` or `SEED_ADMIN_EMAIL`. Then run `db:seed`.
2. `cp apps/admin/.env.example apps/admin/.env.local` and set `SESSION_SECRET`.
   `MEDIA_PUBLIC_BASE_URL` is where the API serves photos from; the default fits the local MinIO.
3. `pnpm --filter @celis/api dev` and `pnpm --filter @celis/admin dev`, then open http://localhost:3002.
   The API prints codes and email links to its output.

Use Chrome, Edge or Firefox for development: Safari does not store `Secure` cookies from `http://localhost`.

## How it works

- **Tokens never reach scripts in the browser.** Forms call route handlers in `src/app/api`; these call the
  API and store the tokens in an encrypted, httpOnly cookie (`src/server/session.ts`).
- **`src/proxy.ts`** (Next.js 16's name for middleware) runs first: sign-in, second factor, role, 30 minutes
  without activity, token renewal, CSP. New routes are closed unless they are listed there.
- **Roles** are in `src/lib/access.ts`: one list for the menu, the proxy and the pages.

## Moderation

- **`/queue`** keeps the list and the open case on one page (`components/moderation/queue-workspace.tsx`). Opening a case
  claims it, skipping gives it back. A decision leaves the list at once; if the API refuses, the case returns.
- **Keys:** J/K next and previous, Enter open, A approve, R reject, X remove, Z photos, Esc back, ? help. In the
  dialog, 1–9 and 0 choose the reason and Enter sends. Add keys with `useShortcuts()`.
- **The message preview** uses the code that sends the notification (`@celis/i18n/notifications`).
- **"Recorded in the audit log"** appears after the API answered: it writes the entry in the same transaction.
- `/api/queue/count` is asked by a timer and does not count as activity (`BACKGROUND_PATHS` in `proxy.ts`).

## Catalog, settings and metrics

- **Editors** are in `components/catalog` and `components/settings`. Send changes with `useChange()`: it reports the
  result and loads the page again. `wrongFields()` marks the fields that a schema or the API refused.
- **The preview of a field** runs `validateAttributes`, the check of the apps and the API.
- **Charts** are plain HTML (`components/dashboard/charts.tsx`). Every number is also there as text.
- After a change to categories or places, route handlers call `forgetReference()`.

## Adding things

- **A page:** `src/app/(panel)/<path>/page.tsx`, starting with `await openSection('/<path>')`, and an entry in
  `access.ts`. Read data with `callApi('GET /v1/…')`. Errors go to `(panel)/error.tsx`; slow parts belong in
  `<Suspense>` with a `Skeleton`.
- **A change from the browser:** a route handler made with `post(schema, …)` from `src/server/route.ts`, called with
  `postJson()`. Show failures with `toast.error(errorText(messages, error))`.
- **A text:** `packages/i18n/src/admin.ts`, in English and Somali.
- **A shadcn component:** copy it to `src/components/ui`, or run
  `pnpm dlx shadcn@latest add <name>` in this folder (`components.json` is set up).

## Tests

```sh
pnpm --filter @celis/admin test
pnpm --filter @celis/admin exec playwright install chromium   # once
pnpm --filter @celis/admin test:e2e                           # needs Docker
```

`test:e2e` starts an API with test accounts in throwaway containers (`apps/api/scripts/staff-env.mjs`).
With `PLAYWRIGHT_CHANNEL=chrome` it uses the installed Chrome and needs no download.
