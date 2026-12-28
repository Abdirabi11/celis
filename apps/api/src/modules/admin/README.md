# Admin module

Staff-only API for the admin dashboard: moderation queue, decisions, bans, category management.

- Blueprint: §3.2, §4.6
- Endpoints (planned): /admin/queue, /admin/listings/{id}/decision, /admin/users/{id}/ban, /admin/categories
- Tables: audit_log (+ the tables of the modules it drives)

## Boundaries

- Everything other modules may use is exported from `index.ts`. Do not import
  another module's files directly; the `celis/module-boundaries` lint rule fails the build.
- Request/response schemas live in `@celis/contracts` and are reused here.
- Shared infrastructure (Prisma, Redis, queues, rate limits) comes from `src/infra` and `src/common`.
