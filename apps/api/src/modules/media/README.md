# Media module

Photo uploads: presigned URLs to R2/MinIO, completion, status and variant URLs. The image work
happens in the worker process: see `../media-worker`.

- Blueprint: §3.4, §1.4
- Endpoints: POST /v1/media/upload-url, POST /v1/media/:id/complete, GET /v1/media/:id. Decisions: ADR-0007
- To attach uploads to something, call `MediaService.lockAttachable()` in the same transaction; to show
  them, `MediaService.variantsOf()`
- Tables: media, listing_media

## Boundaries

- Everything other modules may use is exported from `index.ts`. Do not import
  another module's files directly; the `celis/module-boundaries` lint rule fails the build.
- Request/response schemas live in `@celis/contracts` and are reused here.
- Shared infrastructure (Prisma, Redis, queues, rate limits) comes from `src/infra` and `src/common`.
