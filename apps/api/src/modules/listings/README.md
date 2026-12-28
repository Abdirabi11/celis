# Listings module

Listing drafts, publish, edit, mark sold, renew, delete; lifecycle, duplicate prevention, contact reveal logging, outbox writes.

- Blueprint: §3.2, §4.2, §4.3, §4.4
- Endpoints (planned): POST /listings, PATCH /listings/{id}, POST /listings/{id}/publish|mark-sold|renew, DELETE /listings/{id}, GET /listings/{id}, POST /listings/{id}/contact
- Tables: listings, listing_status_history, listing_views, contact_events, outbox

## Boundaries

- Everything other modules may use is exported from `index.ts`. Do not import
  another module's files directly; the `celis/module-boundaries` lint rule fails the build.
- Request/response schemas live in `@celis/contracts` and are reused here.
- Shared infrastructure (Prisma, Redis, queues, rate limits) comes from `src/infra` and `src/common`.
