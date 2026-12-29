import { moderationReasonText } from '@celis/i18n';
import type { ModerationReason } from '@celis/i18n';

import type { Prisma, User } from '../../generated/prisma/client.js';

/** Messages from moderation. Delivery (push, SMS, email): Prompt 12. */
export type ModerationMessage =
  | 'listing.approved'
  | 'listing.rejected'
  | 'listing.removed'
  | 'account.limited'
  | 'account.suspended'
  | 'account.banned'
  | 'account.restored'
  | 'appeal.accepted'
  | 'appeal.rejected';

/** Queues a message in the outbox, with the reason in the user's language. Never include notes. */
export async function notify(
  tx: Prisma.TransactionClient,
  user: Pick<User, 'id' | 'locale'>,
  event: ModerationMessage,
  {
    reasonCode,
    ...payload
  }: Prisma.InputJsonObject & { reasonCode?: ModerationReason | undefined },
): Promise<void> {
  await tx.outbox.create({
    data: {
      aggregate: 'notification',
      aggregateId: user.id,
      event,
      payload: {
        userId: user.id,
        ...payload,
        ...(reasonCode === undefined
          ? {}
          : { reasonCode, reason: moderationReasonText(reasonCode, user.locale) }),
      },
    },
  });
}
