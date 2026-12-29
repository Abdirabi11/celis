# Contacts module

The call and WhatsApp handoff: gives a buyer the seller's number, with limits and a log.
Decisions: [ADR-0010](../../../../../docs/decisions/ADR-0010-engagement-and-safety.md).

- Blueprint: §3.2, §4.4, §4.5
- Endpoint: `POST /listings/{id}/contact`
- Tables: contact_events

Texts (WhatsApp message, safety tips) are in `packages/i18n/src/contact.ts` and need a native review.

## Boundaries

- Everything other modules may use is exported from `index.ts`. Do not import
  another module's files directly; the `celis/module-boundaries` lint rule fails the build.
- Request/response schemas live in `@celis/contracts` and are reused here.
