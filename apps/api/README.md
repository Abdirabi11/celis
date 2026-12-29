# @celis/api

NestJS 12 on Fastify: the Celis REST API (`/v1`) plus the Prisma schema, migrations and seed.
Decisions are recorded in [ADR-0002](../../docs/decisions/ADR-0002-database-schema-and-seed.md)
(database), [ADR-0003](../../docs/decisions/ADR-0003-api-skeleton.md) (application skeleton) and
[ADR-0004](../../docs/decisions/ADR-0004-phone-otp-auth.md) (phone OTP, tokens, sessions) and
[ADR-0005](../../docs/decisions/ADR-0005-email-login-and-account.md) (email login, linking, consent, deletion) and
[ADR-0006](../../docs/decisions/ADR-0006-categories-and-locations.md) (categories, locations, reference cache) and
[ADR-0007](../../docs/decisions/ADR-0007-media-pipeline.md) (uploads, image worker, cleanup),
[ADR-0008](../../docs/decisions/ADR-0008-listings-core.md) (listings, checks, expiry),
[ADR-0009](../../docs/decisions/ADR-0009-search.md) (search, outbox worker, metrics),
[ADR-0010](../../docs/decisions/ADR-0010-engagement-and-safety.md) (favorites, contact, reports, blocks, trust),
[ADR-0011](../../docs/decisions/ADR-0011-moderation-backend.md) (moderation, staff 2FA, strikes, appeals),
[ADR-0012](../../docs/decisions/ADR-0012-notifications.md) (notifications) and
[ADR-0013](../../docs/decisions/ADR-0013-api-hardening.md) (hardening, idempotency, tests).
Guide for client developers: [docs/api](../../docs/api/README.md).

## Run it

```sh
pnpm infra:up                                  # Postgres, Redis, Meilisearch, MinIO
cp apps/api/.env.example apps/api/.env         # then fill in the same values as the root .env
pnpm --filter @celis/api auth:keygen >> apps/api/.env   # JWT key, OTP + TOTP secrets (then delete the
                                               # JWT_*/OTP_*/TOTP_* placeholder lines above them)
pnpm --filter @celis/api dev                   # http://localhost:3000
curl http://localhost:3000/health/ready        # every dependency should be "up"
open http://localhost:3000/docs                # Swagger UI (not served in production)
```

Photos are processed by a second process, which also deletes old files and sends notifications:

```sh
pnpm --filter @celis/api worker:dev            # background worker; `start:worker` runs the built one
pnpm --filter @celis/api search:reindex       # rebuild the search index without downtime
```

### Sign in locally

With `NODE_ENV=development` the console SMS provider is on: codes are printed to the API's
stderr as `[sms:console] to +2526…: Celis: …`, never sent.

```sh
DEVICE=$(uuidgen)
curl -X POST localhost:3000/v1/auth/otp/request -H "x-device-id: $DEVICE" \
  -H 'content-type: application/json' -d '{"phone":"0612345678","locale":"en"}'
# read the code from the API output, then:
curl -X POST localhost:3000/v1/auth/otp/verify -H "x-device-id: $DEVICE" \
  -H 'content-type: application/json' \
  -d "{\"phone\":\"0612345678\",\"code\":\"<code>\",\"deviceId\":\"$DEVICE\",\"platform\":\"web\",
       \"consent\":{\"termsVersion\":\"2026-12-28\",\"privacyVersion\":\"2026-12-28\"}}"
```

`consent` is needed when the sign-in creates the account; the versions are `LEGAL_VERSIONS` in
`@celis/contracts`. Email links work the same way (`/v1/auth/email/magic-link`, then
`/v1/auth/email/verify` with the `token` from the printed link): the console email provider prints
them as `[email:console] to …`.

## Layout

```
src/
├── main.ts               Boot: validate env (fail fast), create app, listen
├── worker.ts             Entry of the background worker (worker.module.ts: its modules, no HTTP)
├── app.factory.ts        Fastify adapter (100 KB body limit, request IDs), helmet, CORS, /v1 prefix, /docs
├── app.module.ts         Wires config, logger, infra, rate limits, health and the feature modules
├── config/               Zod env schema → typed AppConfig (APP_CONFIG token)
├── common/
│   ├── errors/           AppError + global filter → { error: { code, message, details?, requestId } }
│   ├── logging/          pino config, redaction (authorization, phone numbers, OTP codes), request IDs
│   ├── rate-limit/       @RateLimit decorator, Redis sliding-window store (Lua), guard, §4.4 policies
│   ├── auth/             @Public(), @Roles(), @CurrentUser() (guards live in modules/auth)
│   ├── audit/            AuditService → audit_log (auth.login, auth.logout, auth.token_reuse, …)
│   ├── ids/              uuidv7()
│   ├── request-context/  X-Device-Id guard, @DeviceId(), @RequireDeviceId()
│   └── validation/       Global Zod (Standard Schema) validation pipe
├── infra/                Email (Resend, console), Prisma, Redis, reference cache, BullMQ queues, Meilisearch and S3 clients (with shutdown hooks)
├── health/               GET /health/live, GET /health/ready (db, redis, meili, s3)
├── openapi/              Document builder and the offline openapi.json exporter
├── modules/              Feature modules (auth, users, …): each has index.ts (public API) + README
├── db/                   Prisma client factory and the seed
└── generated/            Prisma Client (git-ignored, `pnpm db:generate`)
```

## Conventions for new endpoints

- **Schemas**: define request/response Zod schemas in `@celis/contracts` and reuse them:
  `@Body({ schema: CreateListingSchema }) body: CreateListingInput`. The global pipe validates and
  returns the parsed value; failures become `400 VALIDATION_FAILED` with per-field `details`.
  Document responses with `@ApiResponse({ status, standardSchema })`.
- **Errors**: throw `new AppError(ERROR_CODES.X, 'Short client-safe message', { details })`.
  Codes live in `@celis/contracts` and never change once published.
- **Auth**: every route needs an access token unless marked `@Public()`. Use
  `@CurrentUser() user: AuthenticatedUser` and `@Roles('moderator')`.
- **Rate limits**: `@RateLimit({ ...RATE_LIMIT_POLICIES.contactReveal, key: 'user' })`. Limits
  scale with the trust tier (`new` / `established` / `pro`); anonymous requests use `new`.
  Responses carry `RateLimit-Limit`, `RateLimit-Remaining` and, on 429, `Retry-After`.
- **Boundaries**: import another feature module only through its `index.ts`
  (lint rule `celis/module-boundaries`).
- **Tests**: unit tests next to the code (`*.test.ts`); endpoint e2e tests in `test/*.e2e.test.ts`.
- After changing routes or schemas, run `pnpm --filter @celis/api openapi:export` and commit
  `openapi.json` (an e2e test fails when it is stale).
