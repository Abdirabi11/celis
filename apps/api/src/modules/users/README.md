# Users module

Profile, account deletion, trust score and trust tier, verification badges, blocks.

- Blueprint: §3.2, §4.5
- Endpoints: GET / PATCH / DELETE /v1/me, GET /v1/me/export, GET /v1/me/sessions,
  DELETE /v1/me/sessions/:id. Planned: POST /blocks/{userId}
- `account-deletion.service.ts`: a new table with personal data must be erased here, and exported in
  `account-export.service.ts`
- Tables: users, user_verifications, blocks, device_fingerprints

## Boundaries

- Everything other modules may use is exported from `index.ts`. Do not import
  another module's files directly; the `celis/module-boundaries` lint rule fails the build.
- Request/response schemas live in `@celis/contracts` and are reused here.
- Shared infrastructure (Prisma, Redis, queues, rate limits) comes from `src/infra` and `src/common`.
