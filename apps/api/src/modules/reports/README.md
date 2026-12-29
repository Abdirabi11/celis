# Reports module

User reports on listings and profiles. Opens moderation cases and hides listings that several
trusted people reported. Decisions: [ADR-0010](../../../../../docs/decisions/ADR-0010-engagement-and-safety.md).

- Blueprint: §3.2, §4.5, §4.6
- Endpoints: `POST /reports`, `GET /me/reports`
- Tables: reports, moderation_cases
- Later: decisions (Prompt 11), messages as targets (Phase 2)

## Boundaries

- Everything other modules may use is exported from `index.ts`. Do not import
  another module's files directly; the `celis/module-boundaries` lint rule fails the build.
- Request/response schemas live in `@celis/contracts` and are reused here.
