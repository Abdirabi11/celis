# Favorites module

Favorite listings and saved searches. Decisions: [ADR-0010](../../../../../docs/decisions/ADR-0010-engagement-and-safety.md).

- Blueprint: §3.2
- Endpoints: `POST|DELETE /favorites/{listingId}`, `GET /me/favorites`,
  `POST|GET /saved-searches`, `DELETE /saved-searches/{id}`
- Tables: favorites, saved_searches, listings (favorite_count)
- Phase 2: alerts for saved searches (`saved-searches/saved-search-matcher.ts` is a stub)

## Boundaries

- Everything other modules may use is exported from `index.ts`. Do not import
  another module's files directly; the `celis/module-boundaries` lint rule fails the build.
- Request/response schemas live in `@celis/contracts` and are reused here.
