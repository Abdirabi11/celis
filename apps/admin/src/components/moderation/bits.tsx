'use client';

import Link from 'next/link';

import type { ListingStatus, UserStatus } from '@celis/contracts';
import { formatMessage } from '@celis/i18n/admin';

import { useMessages } from '@/components/messages';
import { Badge } from '@/components/ui/badge';
import { labelOf, STATUS_TONES } from '@/lib/labels';

/** Small parts that several moderation pages share. */

export function StatusBadge({ status }: { status: ListingStatus | UserStatus }) {
  const { statuses } = useMessages();
  return <Badge tone={STATUS_TONES[status]}>{labelOf(statuses, status)}</Badge>;
}

/** Like StatusBadge, where the status may also be the normal one: accounts are not "online". */
export function AccountStatusBadge({ status }: { status: UserStatus }) {
  const { user } = useMessages();
  return status === 'active' ? (
    <Badge tone="good">{user.active}</Badge>
  ) : (
    <StatusBadge status={status} />
  );
}

export function Kbd({ children }: { children: string }) {
  return (
    <kbd className="rounded-sm border border-current/30 px-1 font-mono text-[0.7rem] leading-4 opacity-80">
      {children}
    </kbd>
  );
}

interface PersonRef {
  id: string;
  displayName: string | null;
  status: UserStatus;
  trustScore: number;
  strikes: number;
}

/** Name with what matters about the account. Active accounts need no badge. */
export function Person({ person }: { person: PersonRef }) {
  const { review } = useMessages();
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <Link
        href={`/users/${person.id}`}
        className="font-medium text-primary underline-offset-4 hover:underline"
      >
        {person.displayName ?? review.noName}
      </Link>
      <span className="text-sm text-muted-foreground">
        {formatMessage(review.trust, { score: person.trustScore })}
      </span>
      {person.strikes > 0 && (
        <Badge tone="warning">{formatMessage(review.strikes, { count: person.strikes })}</Badge>
      )}
      {person.status !== 'active' && <StatusBadge status={person.status} />}
    </span>
  );
}

/** A photo that may be missing. */
export function Thumb({ src, alt = '' }: { src: string | null; alt?: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- ready-made sizes from the CDN
    <img
      src={src}
      alt={alt}
      loading="lazy"
      className="aspect-square size-14 shrink-0 rounded-md bg-muted object-cover"
    />
  ) : (
    <span aria-hidden className="block size-14 shrink-0 rounded-md bg-muted" />
  );
}
