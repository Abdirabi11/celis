# Reports module

User reports on listings, profiles and messages, with reason codes; reporter sees status.

- Blueprint: §3.2, §4.5
- Endpoints (planned): POST /reports
- Tables: reports

## Boundaries

- Everything other modules may use is exported from `index.ts`. Do not import
  another module's files directly; the `celis/module-boundaries` lint rule fails the build.
- Request/response schemas live in `@celis/contracts` and are reused here.
- Shared infrastructure (Prisma, Redis, queues, rate limits) comes from `src/infra` and `src/common`.
