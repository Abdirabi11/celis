# Moderation module

Pre-review and post-publish queues, banned-term scanning, decisions and the append-only action log.

- Blueprint: §4.1, §4.6
- Endpoints (planned): (used by admin and listings)
- Tables: moderation_cases, moderation_actions, banned_terms

## Boundaries

- Everything other modules may use is exported from `index.ts`. Do not import
  another module's files directly; the `celis/module-boundaries` lint rule fails the build.
- Request/response schemas live in `@celis/contracts` and are reused here.
- Shared infrastructure (Prisma, Redis, queues, rate limits) comes from `src/infra` and `src/common`.
