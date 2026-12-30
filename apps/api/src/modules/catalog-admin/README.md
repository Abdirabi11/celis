# Catalog admin module

Admins change categories, their fields and places. Decisions:
[ADR-0016](../../../../../docs/decisions/ADR-0016-catalog-config-metrics.md).

- Blueprint: §3.3, §4.6
- Tables: categories, category_translations, category_attributes, category_attribute_options,
  attribute_translations, regions, cities, districts

All endpoints are under `/v1/admin` and need the role admin:

| Endpoint                                              | Job                                     |
| ----------------------------------------------------- | --------------------------------------- |
| `GET`, `POST /categories`, `PATCH`, `DELETE …/:id`    | The tree with everything in it          |
| `POST /categories/order`                              | Order among siblings                    |
| `POST /categories/:id/attributes`, `POST …/order`     | Fields of the posting form              |
| `PATCH`, `DELETE /attributes/:id`                     | `ATTRIBUTE_IN_USE` until `acknowledged` |
| `GET /locations`                                      | Regions with cities and districts       |
| `POST`, `PATCH`, `DELETE /{regions,cities,districts}` | Places; `isLaunchCity` opens a city     |

## Rules

- Every change goes through `CatalogEditor`: lock, audit entry, commit, then new public lists.
- Never change `key`, `type` or the `value` of an option: listings store them.
- Changes that listings are indexed with go through `ListingEventsService.catalogChanged()`.

## Boundaries

- Everything other modules may use is exported from `index.ts`. Do not import
  another module's files directly; the `celis/module-boundaries` lint rule fails the build.
- Request/response schemas live in `@celis/contracts` and are reused here.
- Shared infrastructure (Prisma, Redis, queues, rate limits) comes from `src/infra` and `src/common`.
