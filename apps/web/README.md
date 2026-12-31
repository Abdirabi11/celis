# @celis/web

The public website: Next.js (App Router), Tailwind and next-intl, in Somali (default), English and Arabic.
Decisions: [ADR-0017](../../docs/decisions/ADR-0017-web-foundation.md) (foundation),
[ADR-0018](../../docs/decisions/ADR-0018-web-browse-and-search.md) (browse and search),
[ADR-0019](../../docs/decisions/ADR-0019-web-listing-detail.md) (listing and seller pages),
[ADR-0020](../../docs/decisions/ADR-0020-web-posting.md) (posting and own listings).

## Start

1. `cp apps/web/.env.example apps/web/.env.local` and set `SESSION_SECRET`.
2. `pnpm --filter @celis/api dev` and `pnpm --filter @celis/web dev`, then open http://localhost:3001.
   The API prints codes and email links to its output. Photos need `pnpm --filter @celis/api worker:dev` too.

Use Chrome, Edge or Firefox for development: Safari does not store `Secure` cookies from `http://localhost`.

## How it works

- **Language:** every page lives under `/so`, `/en` or `/ar`. `src/proxy.ts` (Next.js 16's name for middleware) adds
  a missing language from the cookie `celis_locale`, then `Accept-Language`, then Somali.
- **Texts** come from `@celis/i18n/app`. Pages without forms send none to the browser; wrap forms in `<FormMessages>`
  with the sections they need.
- **Mirroring:** use `ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`, `text-start`. ESLint refuses `ml-`, `left-` and the like.
  Arrows get `rtl:-scale-x-100`; phone numbers and codes `dir="ltr"`.
- **Sign-in:** forms call route handlers in `src/app/api`, which keep the tokens in an encrypted, httpOnly cookie. The
  proxy renews them and guards `/account`, `/me` and `/post`. Server pages call the API with `callApi()` from `src/server/user.ts`.
- **Public pages are the same for everybody.** Do not read cookies in the layout. Only home (the city) and search are
  made for each visit; `/{language}/{city}/{category}` is made again at most every 5 minutes.
- **Listing and seller pages know who looks** (`readsSession` in `src/lib/paths.ts`): the proxy renews the tokens for
  them too, but sends nobody to the sign-in page. It also gives gone listings the status 410.
- **Addresses of listings** come from `listingPath()` in `src/lib/listing-url.ts`; only the ID in them counts.
- **Search filters live in the address.** `src/lib/search-url.ts` is the only place that reads and writes them.
- **Cards are finished text** (`src/server/listings.ts`): browsers get no code for prices, dates or placeholders.
- **Photos** load when they are about to be seen, and in low-data mode when they are tapped: `src/lib/photo-script.ts`.
  They need `loading="lazy"` inside a frame with a fixed size and `data-photo`, see `listing-card.tsx`.
- **Posting** (`src/lib/selling`): rules in `machine.ts`, checks in `form.ts`, network and storage in `controller.ts`.
  Every step can be interrupted and repeated. A new field belongs in `form.ts` and `checkForm`, and in `sell.problems`.
- **Client components** import `@celis/contracts/phone`, `/listings`, `/attributes`, `/contact-info` and `@celis/i18n/locales`, not the package indexes: those bring all
  schemas and message templates along.

## Tests

- `pnpm --filter @celis/web test`: helpers, proxy, route handlers, forms and the posting flow.
- `pnpm --filter @celis/web test:e2e`: Playwright against a production build and a real API in throwaway containers.
  Needs Docker and `pnpm --filter @celis/web exec playwright install chromium`, or `PLAYWRIGHT_CHANNEL=chrome` for the
  installed Chrome. After a wanted change of the Arabic header, add `--update-snapshots` and look at the pictures in
  `e2e/snapshots`.
- `pnpm --filter @celis/web perf:budget`: what a phone downloads before scrolling, at most 300 KB (blueprint §1.4).
  Needs what the e2e tests need. `--url=http://localhost:3001` measures a website that runs already, which is faster.
