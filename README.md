# Celis

C2C second-hand classifieds marketplace for Somalia. This is a pnpm + Turborepo monorepo holding the API, the public web app, the staff admin, the mobile app and the packages they share.

The plan lives in [`docs/blueprint/`](docs/blueprint/). Recorded decisions live in [`docs/decisions/`](docs/decisions/), starting with [ADR-0001](docs/decisions/ADR-0001-monorepo-and-stack.md).

## Prerequisites

- **Node.js 22 LTS** (`.nvmrc`; 22.12 or newer). With nvm: `nvm install && nvm use`.
- **pnpm 10**. Any pnpm 10 install works: pnpm switches itself to the exact version pinned in `package.json` (`packageManager`). Enable it with `corepack enable pnpm`, or see [pnpm.io/installation](https://pnpm.io/installation).
- **Docker Desktop** (Apple Silicon is supported: every image is multi-arch) with Docker Compose v2.
- `openssl`, for generating local secrets (ships with macOS).

## Setup from a clean clone

1. `git clone <repo-url> celis && cd celis`
2. `nvm use` (or make sure `node -v` prints v22.12 or newer)
3. `pnpm install`. Build scripts follow `pnpm-workspace.yaml`: `onlyBuiltDependencies` run, `ignoredBuiltDependencies` are skipped on purpose. Approve nothing else.
4. `cp .env.example .env`
5. In `.env`, replace every `replace-me`: run `openssl rand -hex 24` for `POSTGRES_PASSWORD` (also put it inside `DATABASE_URL`), `MEILI_MASTER_KEY` and `S3_SECRET_KEY`, and choose any `S3_ACCESS_KEY` (3+ characters).
6. `cp apps/api/.env.example apps/api/.env` and copy in the same values. Then run `pnpm --filter @celis/api auth:keygen` and replace the `JWT_PRIVATE_KEY`, `JWT_KEY_ID`, `OTP_HMAC_SECRET` and `TOTP_ENCRYPTION_KEY` placeholders with its output. For the admin app, set `SEED_ADMIN_PHONE` and/or `SEED_ADMIN_EMAIL`. Leave the SMS and email provider variables empty: in development the console providers print login codes and email links to the API's output.
7. `pnpm infra:up`. This validates `.env`, starts Postgres, Redis, Meilisearch and MinIO, waits until all are healthy, and creates the media buckets.
8. `pnpm infra:ps`. All four services should show `(healthy)`, and `minio-init` should show `Exited (0)`.
9. `pnpm --filter @celis/api db:migrate:deploy && pnpm --filter @celis/api db:seed`
10. `pnpm lint && pnpm typecheck && pnpm test && pnpm build`
11. `pnpm --filter @celis/api dev`, then `curl http://localhost:3000/health/ready`: every check should be `up`. Swagger UI is at http://localhost:3000/docs.
12. Admin app: `cp apps/admin/.env.example apps/admin/.env.local`, set `SESSION_SECRET` to the output of `openssl rand -base64 32` (`MEDIA_PUBLIC_BASE_URL` can stay as it is), then `pnpm --filter @celis/admin dev` and open http://localhost:3002. See [apps/admin/README.md](apps/admin/README.md).
13. Website: `cp apps/web/.env.example apps/web/.env.local`, set `SESSION_SECRET` to another output of `openssl rand -base64 32`, then `pnpm --filter @celis/web dev` and open http://localhost:3001. See [apps/web/README.md](apps/web/README.md).

## Scripts (run from the repo root)

| Script                              | What it does                                                                               |
| ----------------------------------- | ------------------------------------------------------------------------------------------ |
| `pnpm dev`                          | Runs every workspace's `dev` task (persistent, never cached)                               |
| `pnpm build`                        | Builds all workspaces in dependency order                                                  |
| `pnpm lint`                         | ESLint (flat config from `@celis/config`) in every workspace                               |
| `pnpm typecheck`                    | `tsc --noEmit` in every workspace                                                          |
| `pnpm test`                         | Vitest unit tests in every workspace                                                       |
| `pnpm test:e2e`                     | End-to-end tests of the API and the admin app (needs Docker and Playwright's Chromium)     |
| `pnpm clean`                        | Removes `dist`, `.turbo`, `coverage`                                                       |
| `pnpm format` / `pnpm format:check` | Prettier write / check                                                                     |
| `pnpm infra:up`                     | Validates `.env`, then `docker compose up -d --wait`                                       |
| `pnpm infra:down`                   | Stops containers; data volumes are kept                                                    |
| `pnpm infra:logs`                   | Follows logs from all services                                                             |
| `pnpm infra:ps`                     | Shows container status                                                                     |
| `pnpm infra:reset`                  | ⚠️ Stops containers and **deletes all local data volumes**. Asks you to type `reset` first |

### Database scripts (`pnpm --filter @celis/api <script>`)

| Script              | What it does                                                                                                                             |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `db:generate`       | Generates Prisma Client into `apps/api/src/generated/prisma` (also runs automatically before build/lint/typecheck/test)                  |
| `db:migrate:dev`    | Creates and applies a migration from `schema.prisma` changes (development only)                                                          |
| `db:migrate:deploy` | Applies pending migrations (CI, staging, production)                                                                                     |
| `db:seed`           | Compiles and runs the idempotent seed (locations, categories, banned terms, optional admin from `SEED_ADMIN_PHONE` / `SEED_ADMIN_EMAIL`) |
| `db:studio`         | Opens Prisma Studio to browse the data                                                                                                   |
| `db:reset`          | ⚠️ Drops every table in `DATABASE_URL`, re-applies migrations and re-seeds. Asks you to type `reset` first                               |

Seed data lives in `apps/api/prisma/seed-data/*.json`; translators edit those files. The seed only adds what is missing: later changes are made in the admin app ([ADR-0016](docs/decisions/ADR-0016-catalog-config-metrics.md)). Schema decisions are in [ADR-0002](docs/decisions/ADR-0002-database-schema-and-seed.md). `pnpm test:e2e` needs Docker only: it starts its own services in throwaway containers and never touches your data.

### API scripts (`pnpm --filter @celis/api <script>`)

| Script           | What it does                                                                                                                  |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `dev`            | Compiles, then `tsc --watch` + `node --watch` (restarts on change). Reads `apps/api/.env`                                     |
| `start`          | Runs the compiled API (`dist/main.js`)                                                                                        |
| `auth:keygen`    | Prints a fresh `JWT_KEY_ID`, `JWT_PRIVATE_KEY` (Ed25519; `-- --es256` for P-256), `OTP_HMAC_SECRET` and `TOTP_ENCRYPTION_KEY` |
| `openapi:export` | Writes `apps/api/openapi.json` without contacting any service. Commit it; an e2e test checks drift                            |
| `test:e2e`       | HTTP + database e2e tests in throwaway containers (needs Docker only)                                                         |
| `load:env`       | Starts the API with 20,000 listings in a throwaway database, for [tools/load](tools/load/README.md)                           |

The API skeleton (Fastify adapter, config, logging, errors, validation, rate limits, health, module boundaries) is described in [ADR-0003](docs/decisions/ADR-0003-api-skeleton.md) and in [apps/api/README.md](apps/api/README.md). Phone OTP sign-in, tokens and sessions: [ADR-0004](docs/decisions/ADR-0004-phone-otp-auth.md). Email login, linking, consent and account deletion: [ADR-0005](docs/decisions/ADR-0005-email-login-and-account.md). Categories, locations and attribute validation: [ADR-0006](docs/decisions/ADR-0006-categories-and-locations.md). Photo uploads and the image worker (`pnpm --filter @celis/api worker:dev`): [ADR-0007](docs/decisions/ADR-0007-media-pipeline.md). Listings, automatic checks and expiry: [ADR-0008](docs/decisions/ADR-0008-listings-core.md). Search, its index worker and `search:reindex`: [ADR-0009](docs/decisions/ADR-0009-search.md). Favorites, contact, reports, blocks and trust: [ADR-0010](docs/decisions/ADR-0010-engagement-and-safety.md). Moderation, staff two-factor login, strikes and appeals: [ADR-0011](docs/decisions/ADR-0011-moderation-backend.md). Notifications (in the app, push, SMS, email), quiet hours and preferences: [ADR-0012](docs/decisions/ADR-0012-notifications.md). Hardening, idempotency and tests: [ADR-0013](docs/decisions/ADR-0013-api-hardening.md). The admin app and its sign-in: [ADR-0014](docs/decisions/ADR-0014-admin-app-shell.md). Moderation in the admin app: [ADR-0015](docs/decisions/ADR-0015-moderation-ui.md). The website and its sign-in: [ADR-0017](docs/decisions/ADR-0017-web-foundation.md). Browsing, search and pages for search engines: [ADR-0018](docs/decisions/ADR-0018-web-browse-and-search.md). The page of a listing and of a seller: [ADR-0019](docs/decisions/ADR-0019-web-listing-detail.md). Posting and managing listings on the website: [ADR-0020](docs/decisions/ADR-0020-web-posting.md).

For client developers: [API guide](docs/api/README.md) and [`@celis/api-client`](packages/api-client/README.md). Security: [checklist](docs/security/api-checklist.md). Speed: [baseline](docs/perf/api-baseline.md), measured with [tools/load](tools/load/README.md); [website, first screen](docs/perf/web-first-screen.md).

Run a task in one workspace with a filter, for example `pnpm turbo run test --filter=@celis/i18n`.

## Local services

All ports bind to `127.0.0.1`. Override them in `.env`.

| Service             | Port | Notes                                         |
| ------------------- | ---- | --------------------------------------------- |
| PostgreSQL 16       | 5432 | database `celis`, user `celis`                |
| Redis 7             | 6379 | append-only persistence                       |
| Meilisearch v1.60.1 | 7700 | needs `MEILI_MASTER_KEY`                      |
| MinIO S3 API        | 9000 | local stand-in for Cloudflare R2              |
| MinIO console       | 9001 | log in with `S3_ACCESS_KEY` / `S3_SECRET_KEY` |

Buckets: `celis-media-originals` (private) and `celis-media-public` (anonymous download, like the CDN-fronted R2 bucket).

The official MinIO images are no longer published. Compose uses the `pgsty/minio` and `pgsty/mc` community builds (see ADR-0001).

`infra:up` links `infra/.env` to the root `.env`, so plain `docker compose -f infra/docker-compose.yml …` commands see the same values.

## Folder map

```
.
├── apps/
│   ├── api/          @celis/api      NestJS (Fastify) REST API /v1, Prisma schema + seed
│   ├── web/          @celis/web      Next.js public web app (so / en / ar)
│   ├── admin/        @celis/admin    Next.js + shadcn/ui staff admin
│   └── mobile/       @celis/mobile   Expo React Native app for Android and iOS
├── packages/
│   ├── api-client/   @celis/api-client Typed API client, generated from openapi.json
│   ├── config/       @celis/config     tsconfig, ESLint, Prettier and Vitest presets
│   ├── contracts/    @celis/contracts  Zod schemas + shared API types
│   ├── i18n/         @celis/i18n       so / en / ar messages and locale helpers (RTL)
│   ├── selling/      @celis/selling    Posting flow without a screen: rules, drafts, uploads (web and mobile)
│   └── ui-tokens/    @celis/ui-tokens  Design tokens for web, admin and mobile
├── infra/            docker-compose.yml for local Postgres, Redis, Meilisearch, MinIO
├── scripts/          infra.mjs (env validation + docker compose wrapper)
├── tools/load/       k6 load tests
├── docs/
│   ├── api/          API guide and e2e coverage report
│   ├── perf/         Measurements
│   ├── security/     API security checklist
│   ├── blueprint/    Project blueprint and index
│   └── decisions/    Architecture decision records
└── .github/workflows CI: lint, typecheck, test, build; e2e with Testcontainers
```

## Conventions

- TypeScript strict everywhere, with `noUncheckedIndexedAccess`. No `any` without a justified `eslint-disable` comment.
- Every module ships with tests. API endpoints also get e2e tests.
- Secrets live only in git-ignored `.env` files. Commit only `.env.example` templates with placeholders.
- **Dependency build scripts:** pnpm blocks them. A new package that needs one (Prisma, Sharp, …) must be approved by the owner and added to `onlyBuiltDependencies` (or, when declined, `ignoredBuiltDependencies`) in `pnpm-workspace.yaml`.
- **API module boundaries:** feature modules in `apps/api/src/modules/*` are imported only through their `index.ts`. The `celis/module-boundaries` ESLint rule enforces this.
- Shared tool versions live in the `catalog:` section of `pnpm-workspace.yaml`. Reference them as `"catalog:"` in a `package.json`.
