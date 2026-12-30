# Categories module

Category tree with so/en/ar translations and attribute schemas (cacheable).

- Blueprint: §3.2, §3.3, §4.2
- Endpoints: GET /v1/categories?locale=so|en|ar (public, cached; ADR-0006)
- Rules for listings: `category-rules.ts`. Attribute validation: `validateAttributes` in `@celis/contracts`
- Changed by the [catalog-admin](../catalog-admin/README.md) module only
- After changing any of these tables, call `CategoriesService.onChanged()` once the change is committed
- Tables: categories, category_translations, category_attributes, category_attribute_options, attribute_translations

## Boundaries

- Everything other modules may use is exported from `index.ts`. Do not import
  another module's files directly; the `celis/module-boundaries` lint rule fails the build.
- Request/response schemas live in `@celis/contracts` and are reused here.
- Shared infrastructure (Prisma, Redis, queues, rate limits) comes from `src/infra` and `src/common`.
