# @celis/web

The public website: Next.js (App Router), Tailwind and next-intl, in Somali (default), English and Arabic.
Decisions: [ADR-0017](../../docs/decisions/ADR-0017-web-foundation.md).

## Start

1. `cp apps/web/.env.example apps/web/.env.local` and set `SESSION_SECRET`.
2. `pnpm --filter @celis/api dev` and `pnpm --filter @celis/web dev`, then open http://localhost:3001.
   The API prints codes and email links to its output.

Use Chrome, Edge or Firefox for development: Safari does not store `Secure` cookies from `http://localhost`.

## How it works

- **Language:** every page lives under `/so`, `/en` or `/ar`. `src/proxy.ts` (Next.js 16's name for middleware) adds
  a missing language from the cookie `celis_locale`, then `Accept-Language`, then Somali.
- **Texts** come from `@celis/i18n/app`. Pages without forms send none to the browser; wrap forms in `<FormMessages>`
  with the sections they need.
- **Mirroring:** use `ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`, `text-start`. ESLint refuses `ml-`, `left-` and the like.
  Arrows get `rtl:-scale-x-100`; phone numbers and codes `dir="ltr"`.
- **Sign-in:** forms call route handlers in `src/app/api`, which keep the tokens in an encrypted, httpOnly cookie. The
  proxy renews them and guards `/account`. Server pages call the API with `callApi()` from `src/server/user.ts`.
- **Public pages are static** and the same for everybody. Do not read cookies in the layout.
- **Client components** import `@celis/contracts/phone` and `@celis/i18n/locales`, not the package indexes: those bring all
  schemas and message templates along.

## Tests

- `pnpm --filter @celis/web test`: helpers, proxy, route handlers and forms.
- `pnpm --filter @celis/web test:e2e`: Playwright against a production build and a real API in throwaway containers.
  Needs Docker and `pnpm --filter @celis/web exec playwright install chromium`, or `PLAYWRIGHT_CHANNEL=chrome` for the
  installed Chrome. After a wanted change of the Arabic header, add `--update-snapshots` and look at the pictures in
  `e2e/snapshots`.
