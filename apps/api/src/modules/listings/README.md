# Listings module

Drafts, automatic checks, publishing, edits, sold, renewals, bumps, removal and expiry.
Decisions: [ADR-0008](../../../../../docs/decisions/ADR-0008-listings-core.md).

- Blueprint: §3.2, §4.2, §4.3, §4.4, §4.6
- Endpoints: `POST /listings`, `GET|PATCH|DELETE /listings/{id}`,
  `POST /listings/{id}/publish|mark-sold|renew|bump`, `GET /me/listings`
- Tables: listings, listing_media, listing_status_history, outbox, idempotency_keys, stock_images
- Elsewhere: search (`search`), contact (`contacts`). Later: view counts

| File                         | Job                                                                |
| ---------------------------- | ------------------------------------------------------------------ |
| `rules/`                     | Pure rules: routing, content hash, dates, text and category checks |
| `listings.service.ts`        | What sellers do; one locked transaction per action                 |
| `duplicates.service.ts`      | Own duplicates, copied photos, linked accounts, stock photos       |
| `listing-queries.service.ts` | Reading, and who may see what                                      |
| `listing-events.service.ts`  | Status history and outbox                                          |
| `expiry/`                    | Hourly job; runs in the worker process only                        |

## Boundaries

- Everything other modules may use is exported from `index.ts`. Do not import
  another module's files directly; the `celis/module-boundaries` lint rule fails the build.
- Never change `listings.status` without `ListingEventsService.statusChanged` in the same transaction.
- Request/response schemas and limits (`LISTING_RULES`) live in `@celis/contracts`.
