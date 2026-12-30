# Locations module

Regions → cities → districts with so/en/ar names; launch-city flag.

- Blueprint: §1.5, §3.2
- Endpoints: GET /v1/locations?locale=so|en|ar (public, cached; ADR-0006)
- Changed by the [catalog-admin](../catalog-admin/README.md) module only
- After changing any of these tables, call `LocationsService.onChanged()` once the change is committed
- Tables: regions, cities, districts

## Boundaries

- Everything other modules may use is exported from `index.ts`. Do not import
  another module's files directly; the `celis/module-boundaries` lint rule fails the build.
- Request/response schemas live in `@celis/contracts` and are reused here.
- Shared infrastructure (Prisma, Redis, queues, rate limits) comes from `src/infra` and `src/common`.
