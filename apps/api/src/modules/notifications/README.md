# Notifications module

Tells users what happened: in the app, by push (FCM), SMS and email.
Decisions: [ADR-0012](../../../../../docs/decisions/ADR-0012-notifications.md).

- Blueprint: §2.4, §3.1, §4.2, §4.6
- Endpoints: `GET /v1/me/notifications`, `POST /v1/me/notifications/read`,
  `POST|DELETE /v1/me/push-tokens`, `GET|PATCH /v1/me/notification-preferences`
- Tables: notifications (one row per channel), notification_preferences, push_tokens, outbox (reads)

```text
queueNotifications(tx, event) → outbox → relay (worker) → NotificationService.send
  → rows in notifications → BullMQ → push / SMS / email
```

| Path               | Job                                                                                    |
| ------------------ | -------------------------------------------------------------------------------------- |
| `core/`            | Which message for which event, which channels, quiet hours; `NotificationService.send` |
| `delivery/`        | Worker only: reads the outbox, sends, retries, sweeps up what was deferred or lost     |
| `inbox.service.ts` | The list in the app, and preferences                                                   |

## Adding a notification

1. `@celis/contracts` `notifications.ts`: the type, its content and its channels.
2. `@celis/i18n` `notifications.ts`: the texts in so, en and ar, and an example in the test.
3. `src/common/events/notification-events.ts`: the event, and `core/from-event.ts`: its message.
4. Call `queueNotifications(tx, …)` in the transaction of the change. Without a transaction:
   `NotificationService.send`.
5. If it can become untrue while it waits: `delivery/is-current.ts`.

## Boundaries

- Everything other modules may use is exported from `index.ts`. Do not import
  another module's files directly; the `celis/module-boundaries` lint rule fails the build.
- Request/response schemas live in `@celis/contracts` and are reused here.
- Shared infrastructure (Prisma, Redis, queues, rate limits) comes from `src/infra` and `src/common`.
