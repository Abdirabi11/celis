# Moderation module

Banned terms, and the cases that wait for a moderator. What moderators do with them: `modules/admin`.
Decisions: [ADR-0011](../../../../../docs/decisions/ADR-0011-moderation-backend.md).

- Blueprint: §4.1, §4.6
- Endpoints: none (`modules/admin` and `modules/listings` use the services)
- Tables: moderation_cases, moderation_actions, banned_terms

| File                                   | Job                                                             |
| -------------------------------------- | --------------------------------------------------------------- |
| `moderation-cases.service.ts`          | Opens, locks and closes cases; the only writer of actions       |
| `banned-terms/restricted-regex.ts`     | Which patterns are allowed. Read it before allowing more syntax |
| `banned-terms/term-matcher.ts`         | Normalizes text and finds terms in it                           |
| `banned-terms/banned-terms.service.ts` | Editing terms; a version in Redis tells every process to reload |

`moderation_actions` is append-only: a database trigger refuses UPDATE, DELETE and TRUNCATE.

## Boundaries

- Everything other modules may use is exported from `index.ts`. Do not import
  another module's files directly; the `celis/module-boundaries` lint rule fails the build.
- Request/response schemas live in `@celis/contracts` and are reused here.
- Shared infrastructure (Prisma, Redis, queues, rate limits) comes from `src/infra` and `src/common`.
