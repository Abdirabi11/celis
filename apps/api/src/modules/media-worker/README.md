# Media worker module

Turns uploads into public image variants, checks them, and deletes files that are no longer needed.
Runs only in the worker process (`src/worker.ts`); the API must not import it, because it loads Sharp.

- Blueprint: §3.4 steps 5–9, §1.4. Decisions: ADR-0007
- Jobs (queue `media`): `media.process`, `media.purge` (account deletion), `media.cleanup` (hourly)
- Tables: media, moderation_cases

| Path                                   | Purpose                                                         |
| -------------------------------------- | --------------------------------------------------------------- |
| `image/process-image.ts`               | The whole pipeline for one file; byte budgets and quality steps |
| `image/decode.ts`                      | Magic bytes, size limit, HEIC, orientation, metadata removal    |
| `image/encode.ts`                      | Best quality within the byte budget                             |
| `image/phash.ts`, `image/watermark.ts` | Perceptual hash, "Celis" mark                                   |
| `safety/`                              | `ImageSafetyProvider`: noop, and a stub for a hosted API        |
| `media-cleanup.service.ts`             | Orphans (24 h), originals (90 days), deleted media, stuck jobs  |
