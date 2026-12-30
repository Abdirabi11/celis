# Admin module

The moderation backend for the staff dashboard. Decisions:
[ADR-0011](../../../../../docs/decisions/ADR-0011-moderation-backend.md),
[ADR-0015](../../../../../docs/decisions/ADR-0015-moderation-ui.md),
[ADR-0016](../../../../../docs/decisions/ADR-0016-catalog-config-metrics.md).

- Blueprint: §3.2, §4.6. Categories and places: [catalog-admin](../catalog-admin/README.md).
- Tables: users (status), user_strikes, appeals, audit_log (+ the tables of the modules it drives)

| Endpoint (`/v1`)                                   | Lowest role      |
| -------------------------------------------------- | ---------------- |
| `GET /admin/queue`                                 | moderator        |
| `POST /admin/cases/:id/{claim,release,close}`      | moderator        |
| `GET /admin/listings/:id`, `POST …/decision`       | moderator        |
| `GET /admin/reports`, `POST …/:id/resolve`         | moderator        |
| `GET /admin/reports/groups`                        | moderator        |
| `POST /admin/appeals/:id/decision`                 | moderator        |
| `GET /admin/metrics/sla`                           | moderator        |
| `GET /admin/metrics/dashboard`                     | moderator        |
| `GET /admin/audit-log`                             | admin            |
| `GET /admin/users/:id`, `POST …/limit`             | moderator        |
| `POST /admin/users/:id/{suspend,ban,unban,badges}` | senior_moderator |
| `GET /admin/banned-terms`, `POST …/test`           | moderator        |
| `POST`, `PATCH`, `DELETE /admin/banned-terms`      | senior_moderator |
| `POST /appeals`                                    | every user       |

| Folder       | Job                                                                  |
| ------------ | -------------------------------------------------------------------- |
| `cases/`     | The queue, claiming, giving back and closing                         |
| `review/`    | Everything about one listing that a decision may depend on           |
| `decisions/` | Approve, reject, remove, and everything that follows                 |
| `sanctions/` | Strikes, status changes, and the worker job that ends limits on time |
| `appeals/`   | Another moderator than the first one decides                         |
| `reports/`   | The inbox; other services answer reports through it                  |
| `users/`     | One user with history; limit, suspend, ban, unban, badge             |
| `sla/`       | Waiting times during opening hours                                   |
| `metrics/`   | Numbers of the dashboard, kept for five minutes                      |
| `audit-log/` | Reads the audit log with filters                                     |

## Adding an endpoint

1. `@StaffOnly()` on the controller or method: checks the role and the second factor.
2. Do everything in one transaction, with an `AuditService.record(…, tx)` for each change.
   No notes and no personal data in the audit `diff`.
3. Lock in this order: user, listing, case.
4. Add it to the matrix in `test/moderation.e2e.test.ts`; the test fails for unlisted routes.

## Boundaries

- Everything other modules may use is exported from `index.ts`. Do not import
  another module's files directly; the `celis/module-boundaries` lint rule fails the build.
- Request/response schemas live in `@celis/contracts` and are reused here.
- Shared infrastructure (Prisma, Redis, queues, rate limits) comes from `src/infra` and `src/common`.
