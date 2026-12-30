'use client';

import Link from 'next/link';

import type { AdminReport, AdminUser } from '@celis/contracts';
import { formatMessage } from '@celis/i18n/admin';

import { useMessages } from '@/components/messages';
import { Person, StatusBadge } from '@/components/moderation/bits';
import { Facts, Section } from '@/components/moderation/listing-review';
import { Badge } from '@/components/ui/badge';
import { formatDate, formatDateTime } from '@/lib/format';
import { labelOf } from '@/lib/labels';

/** Everything staff may know about an account. Phone and email arrive masked from the API. */
export function UserProfile({ user }: { user: AdminUser }) {
  const messages = useMessages();
  const { user: texts, review, tiers, statuses, reasons, actions } = messages;
  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <div className="space-y-4">
        <Section title={texts.profile}>
          <Facts
            rows={[
              ['ID', <code key="id">{user.id}</code>],
              [texts.role, messages.userRoles[user.role]],
              [
                review.trust.replace(' {score}', ''),
                `${String(user.trustScore)} · ${tiers[user.trustTier]}`,
              ],
              [
                texts.badges,
                user.badges.map((badge) => messages.badges[badge]).join(', ') || texts.none,
              ],
              [texts.language, messages.languages[user.locale]],
              [review.created, formatDateTime(user.createdAt)],
              [
                texts.lastActive,
                user.lastActiveAt ? formatDateTime(user.lastActiveAt) : texts.never,
              ],
            ]}
          />
        </Section>
        <Section title={texts.identities}>
          <List
            empty={texts.none}
            items={user.identities.map((identity) => ({
              id: identity.id,
              content: (
                <>
                  <bdi dir="ltr">{identity.maskedValue}</bdi> ·{' '}
                  {identity.verifiedAt ? texts.verified : texts.notVerified}
                </>
              ),
            }))}
          />
        </Section>
        <Section title={texts.sessions}>
          <List
            empty={texts.noSessions}
            items={user.sessions.map((session) => ({
              id: session.id,
              content: (
                <>
                  <span className="font-medium">
                    {{ android: 'Android', ios: 'iOS', web: 'Web' }[session.platform]}
                    {session.appVersion && ` ${session.appVersion}`}
                  </span>{' '}
                  {formatMessage(texts.signedIn, { date: formatDate(session.signedInAt) })} ·{' '}
                  {texts.lastActive}: {formatDateTime(session.lastActiveAt)}
                </>
              ),
            }))}
          />
        </Section>
        <Section title={review.linked}>
          <List
            empty={review.noLinked}
            items={user.linkedAccounts.map((account) => ({
              id: account.id,
              content: <Person person={account} />,
            }))}
          />
          <p className="mt-2 text-xs text-muted-foreground">{review.linkedHint}</p>
        </Section>
        <Section title={texts.listings}>
          <p className="mb-2 text-sm text-muted-foreground">
            {Object.entries(user.listingCounts)
              .map(([status, count]) => `${labelOf(statuses, status)}: ${String(count)}`)
              .join(' · ')}
          </p>
          <List
            empty={texts.noListings}
            items={user.listings.map((listing) => ({
              id: listing.id,
              content: (
                <span className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/listings/${listing.id}`}
                    className="font-medium text-primary underline-offset-4 hover:underline"
                  >
                    <bdi>{listing.title}</bdi>
                  </Link>
                  <StatusBadge status={listing.status} />
                  <span className="text-muted-foreground">{formatDate(listing.createdAt)}</span>
                </span>
              ),
            }))}
          />
        </Section>
      </div>
      <div className="space-y-4">
        <Section title={texts.strikes}>
          <List
            empty={texts.none}
            items={user.strikeHistory.map((strike) => ({
              id: strike.id,
              content: (
                <>
                  {labelOf(reasons, strike.reasonCode)} · {formatDate(strike.createdAt)}{' '}
                  {strike.revokedAt && <Badge>{texts.strikeRevoked}</Badge>}
                </>
              ),
            }))}
          />
        </Section>
        <Section title={texts.reportsReceived}>
          <Reports reports={user.reportsReceived} />
        </Section>
        <Section title={formatMessage(texts.reportsFiled, { count: user.reportsFiledCount })}>
          <Reports reports={user.reportsFiled} />
        </Section>
        <Section title={texts.history}>
          <List
            empty={review.noHistory}
            items={user.history.map((entry, index) => ({
              id: `${entry.caseId} ${String(index)}`,
              content: (
                <>
                  <p>
                    <span className="font-medium">{labelOf(actions, entry.action)}</span>
                    {entry.reasonCode && ` · ${labelOf(reasons, entry.reasonCode)}`}
                    {entry.targetType === 'listing' && (
                      <>
                        {' · '}
                        <Link
                          href={`/listings/${entry.targetId}`}
                          className="text-primary underline underline-offset-4"
                        >
                          {messages.reportsInbox.reviewListing}
                        </Link>
                      </>
                    )}
                  </p>
                  {entry.note && (
                    <p className="break-words">
                      <bdi>“{entry.note}”</bdi>
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    {formatDateTime(entry.createdAt)} ·{' '}
                    {entry.actorId ? (entry.actorName ?? review.noName) : review.bySystem}
                  </p>
                </>
              ),
            }))}
          />
        </Section>
      </div>
    </div>
  );
}

function Reports({ reports }: { reports: AdminReport[] }) {
  const { user: texts, reportReasons, done, reportsInbox } = useMessages();
  const outcome = {
    open: null,
    actioned: done.reportActioned,
    dismissed: done.reportDismissed,
  };
  return (
    <List
      empty={texts.none}
      items={reports.map((report) => ({
        id: report.id,
        content: (
          <>
            <p className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{reportReasons[report.reason]}</span>
              {outcome[report.status] && <Badge>{outcome[report.status]}</Badge>}
              <Link
                href={`/${report.targetType === 'listing' ? 'listings' : 'users'}/${report.targetId}`}
                className="text-primary underline underline-offset-4"
              >
                {report.targetType === 'listing'
                  ? reportsInbox.reviewListing
                  : reportsInbox.openUser}
              </Link>
              <span className="text-muted-foreground">{formatDate(report.createdAt)}</span>
            </p>
            {report.details && (
              <p className="break-words">
                <bdi>“{report.details}”</bdi>
              </p>
            )}
          </>
        ),
      }))}
    />
  );
}

function List({
  items,
  empty,
}: {
  items: { id: string; content: React.ReactNode }[];
  empty: string;
}) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="space-y-2 text-sm">
      {items.map(({ id, content }) => (
        <li key={id}>{content}</li>
      ))}
    </ul>
  );
}
