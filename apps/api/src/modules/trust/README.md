# Trust module

The internal trust score, the tier behind rate limits and listing review, and which accounts
were used on which device. Decisions: [ADR-0010](../../../../../docs/decisions/ADR-0010-engagement-and-safety.md).

- Blueprint: §4.4, §4.5
- Endpoints: none. The score is internal; clients only see `trustTier`.
- Tables: users (trust_score, trust_checked_at), device_fingerprints, audit_log

| File                         | Job                                                            |
| ---------------------------- | -------------------------------------------------------------- |
| `trust-rules.ts`             | Points, caps, tiers. Pure, change the numbers here             |
| `trust.service.ts`           | Counts the facts in the database, stores the score and history |
| `device-registry.service.ts` | Accounts per device; flags devices with more than 3            |
| `worker/`                    | Daily points for account age; runs in the worker process only  |

After a change that matters for the score, call `TrustService.recalculate(tx, userId, reason)` in
the same transaction. Listing sales, rejections and removals do it already (`ListingEventsService`).

## Boundaries

- Everything other modules may use is exported from `index.ts`. Do not import
  another module's files directly; the `celis/module-boundaries` lint rule fails the build.
- Request/response schemas live in `@celis/contracts` and are reused here.
