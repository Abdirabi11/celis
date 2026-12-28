# Media module

Presigned uploads to R2/MinIO, upload completion, image-variant jobs (Sharp worker).

- Blueprint: §3.4, §1.4
- Endpoints (planned): POST /media/upload-url, POST /media/{id}/complete
- Tables: media, listing_media

## Boundaries

- Everything other modules may use is exported from `index.ts`. Do not import
  another module's files directly; the `celis/module-boundaries` lint rule fails the build.
- Request/response schemas live in `@celis/contracts` and are reused here.
- Shared infrastructure (Prisma, Redis, queues, rate limits) comes from `src/infra` and `src/common`.
