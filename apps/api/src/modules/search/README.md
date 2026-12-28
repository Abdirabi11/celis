# Search module

Listing search and feed over Meilisearch (pg_trgm fallback); outbox → index worker.

- Blueprint: §3.1, §3.2
- Endpoints (planned): GET /listings?q=&category=&city=…
- Tables: outbox (consumer); Meilisearch index

## Boundaries

- Everything other modules may use is exported from `index.ts`. Do not import
  another module's files directly; the `celis/module-boundaries` lint rule fails the build.
- Request/response schemas live in `@celis/contracts` and are reused here.
- Shared infrastructure (Prisma, Redis, queues, rate limits) comes from `src/infra` and `src/common`.
