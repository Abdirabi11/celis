# Notifications module

Push (FCM/APNs), SMS and email notifications through the notifications queue.

- Blueprint: §2.4, §3.1
- Endpoints (planned): (internal; push token registration later)
- Tables: notifications, push_tokens

## Boundaries

- Everything other modules may use is exported from `index.ts`. Do not import
  another module's files directly; the `celis/module-boundaries` lint rule fails the build.
- Request/response schemas live in `@celis/contracts` and are reused here.
- Shared infrastructure (Prisma, Redis, queues, rate limits) comes from `src/infra` and `src/common`.
