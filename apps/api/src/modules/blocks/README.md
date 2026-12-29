# Blocks module

Users block each other. The blocked user no longer finds the blocker's listings and cannot get
their number, and is not told. Decisions: [ADR-0010](../../../../../docs/decisions/ADR-0010-engagement-and-safety.md).

- Blueprint: §4.5
- Endpoints: `POST|DELETE /blocks/{userId}`
- Tables: blocks

New ways to show listings must leave out sellers who blocked the visitor: `BlocksService.blockersOf`.

## Boundaries

- Everything other modules may use is exported from `index.ts`. Do not import
  another module's files directly; the `celis/module-boundaries` lint rule fails the build.
- Request/response schemas live in `@celis/contracts` and are reused here.
