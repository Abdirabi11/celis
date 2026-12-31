# Search module

`GET /v1/listings`: search and feed over Meilisearch, with Postgres as the fallback, and
the worker that keeps the index equal to the database.
Decisions: [ADR-0009](../../../../../docs/decisions/ADR-0009-search.md).

- Blueprint: §1.4, §2.4, §3.1, §3.2
- Endpoints: `GET /listings`; `GET /sitemap` and `GET /sitemap/listings` for the website (all public)
- Tables: outbox (reads and marks rows with aggregate `listing` only)

| Part                                   | Job                                                            |
| -------------------------------------- | -------------------------------------------------------------- |
| `listing-document.ts`                  | Listing → index document, and which listings belong in it      |
| `index-settings/`                      | Index settings and synonyms (**draft, needs a native review**) |
| `indexer/listing-indexer.service.ts`   | Bring listings up to date; full rebuild and swap               |
| `indexer/outbox-drainer.service.ts`    | Take changes from the outbox, retry, give up after 8 attempts  |
| `indexer/outbox.worker.ts`             | Once a second; runs in the worker process only                 |
| `query/resolve-search.ts`, `cursor.ts` | Check parameters against the catalog; page cursors             |
| `query/meili-search.ts`                | Search with facets                                             |
| `query/postgres-search.ts`             | Fallback: same filters and sorts, titles only, no facets       |
| `sitemap/`                             | Everything online, for the website's sitemap; from Postgres    |
| `search.metrics.ts`                    | Lag, pending, dead, searches and fallbacks for `GET /metrics`  |

## When to run `pnpm --filter @celis/api search:reindex`

Searches keep working during it. Needed after changing `toListingDocument`
or `MEDIA_PUBLIC_BASE_URL`, after a database restore, and to repair dead
outbox rows once their cause is fixed. Changed synonyms or settings only need a worker restart.
Changes in the admin app need nothing: they write outbox rows, and attributes are filterable by
the pattern `attr_*` (ADR-0016).

## Boundaries

- Everything other modules may use is exported from `index.ts`. Do not import
  another module's files directly; the `celis/module-boundaries` lint rule fails the build.
- Other modules never write to the index. They write an outbox row through
  `ListingEventsService`, in the transaction that makes the change. This includes changes to a
  seller that hide their listings (ban, deletion).
- Request/response schemas live in `@celis/contracts` and are reused here.
