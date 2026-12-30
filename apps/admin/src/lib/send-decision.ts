import type { ListingDecisionResult } from '@celis/contracts';
import { formatMessage } from '@celis/i18n/admin';
import type { AdminMessages } from '@celis/i18n/admin';

import type { CaseDecision } from '@/components/moderation/case-panel';
import { postJson } from '@/lib/post';

export interface Confirmation {
  title: string;
  description: string;
  /** How the account stands after a decision about a listing. */
  seller?: ListingDecisionResult['seller'];
}

/** Sends a decision. Returns what to tell the moderator once the API has saved it. */
export async function sendDecision(
  messages: AdminMessages,
  caseId: string,
  title: string,
  decision: CaseDecision,
): Promise<Confirmation> {
  const { done } = messages;
  switch (decision.kind) {
    case 'listing': {
      const { listingId, body } = decision;
      const result = (await postJson(
        `/api/listings/${listingId}/decision`,
        body,
      )) as ListingDecisionResult;
      const text = { approve: done.approved, reject: done.rejected, remove: done.removed };
      const { status, strikes } = result.seller;
      const after =
        body.decision !== 'remove'
          ? []
          : [
              status === 'banned'
                ? done.sellerBanned
                : formatMessage(done.strikes, { count: strikes }),
            ];
      return {
        title: formatMessage(text[body.decision], { title }),
        description: [...after, done.audit].join(' '),
        seller: result.seller,
      };
    }
    case 'close':
      await postJson(`/api/cases/${caseId}/close`, { note: decision.note });
      return { title: done.closed, description: done.audit };
    case 'appeal':
      await postJson(`/api/appeals/${decision.appealId}/decision`, decision.body);
      return {
        title: decision.body.decision === 'accept' ? done.appealAccepted : done.appealRejected,
        description: done.audit,
      };
  }
}
