# Favorites module

Favourite listings and saved searches.

- Blueprint: §3.2
- Endpoints (planned): POST /favorites/{listingId}, GET /me/favorites, POST /saved-searches
- Tables: favorites, saved_searches

## Boundaries

- Everything other modules may use is exported from `index.ts`. Do not import
  another module's files directly; the `celis/module-boundaries` lint rule fails the build.
- Request/response schemas live in `@celis/contracts` and are reused here.
- Shared infrastructure (Prisma, Redis, queues, rate limits) comes from `src/infra` and `src/common`.
