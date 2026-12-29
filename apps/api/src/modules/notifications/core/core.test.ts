import { describe, expect, it } from 'vitest';

import { NOTIFICATION_TYPES, NotificationContentSchema } from '@celis/contracts';
import type { NotificationChannel, NotificationType } from '@celis/contracts';
import { renderNotification } from '@celis/i18n/notifications';

import { chooseChannels, defaultPriority } from './choose-channels.js';
import { messageFor } from './from-event.js';
import { quietUntil } from './quiet-hours.js';

import type {
  NotificationEvent,
  NotificationEvents,
} from '../../../common/events/notification-events.js';
import type { Recipient } from './choose-channels.js';

describe('quietUntil', () => {
  // Mogadishu time.
  it.each([
    ['2027-01-30T22:59:59', null],
    ['2027-01-30T23:00:00', '2027-01-31T07:00:00'],
    ['2027-01-31T00:00:00', '2027-01-31T07:00:00'],
    ['2027-01-31T02:30:00', '2027-01-31T07:00:00'],
    ['2027-01-31T06:59:59', '2027-01-31T07:00:00'],
    ['2027-01-31T07:00:00', null],
    ['2027-01-31T12:00:00', null],
    ['2027-12-31T23:30:00', '2028-01-01T07:00:00'],
  ])('%s → %s', (time, until) => {
    expect(quietUntil(new Date(`${time}+03:00`))).toEqual(until && new Date(`${until}+03:00`));
  });
});

describe('chooseChannels', () => {
  const everything: Recipient = {
    disabled: [],
    hasVerifiedEmail: true,
    hasVerifiedPhone: true,
    hasPushToken: true,
  };
  const phoneOnly = { ...everything, hasVerifiedEmail: false, hasPushToken: false };

  it.each<[NotificationType, Recipient, NotificationChannel[]]>([
    ['listing_approved', everything, ['in_app', 'push']],
    ['listing_rejected', everything, ['in_app', 'push', 'email']],
    ['listing_rejected', phoneOnly, ['in_app']],
    // SMS only when there is no push.
    ['listing_expiring', everything, ['in_app', 'push']],
    ['listing_expiring', phoneOnly, ['in_app', 'sms']],
    ['listing_expired', phoneOnly, ['in_app']],
    ['account_banned', everything, ['in_app', 'sms', 'email']],
    ['account_banned', phoneOnly, ['in_app', 'sms']],
    ['account_strike', phoneOnly, ['in_app']],
    ['welcome', everything, ['in_app', 'email']],
  ])('%s, case %#', (type, recipient, expected) => {
    expect(chooseChannels(type, recipient)).toEqual(expected);
  });

  it('respects preferences, except for safety notices', () => {
    const off: Recipient = { ...everything, disabled: ['in_app', 'push', 'email', 'sms'] };
    expect(chooseChannels('listing_rejected', off)).toEqual([]);
    expect(chooseChannels('listing_rejected', { ...off, disabled: ['push'] })).toEqual([
      'in_app',
      'email',
    ]);
    expect(chooseChannels('account_strike', off)).toEqual(['in_app', 'push', 'email']);
    expect(chooseChannels('account_banned', off)).toEqual(['in_app', 'sms', 'email']);
    // Turning push off does not turn paid SMS on.
    expect(chooseChannels('listing_expiring', { ...everything, disabled: ['push'] })).toEqual([
      'in_app',
    ]);
  });

  it('can be narrowed by the caller, not widened', () => {
    expect(chooseChannels('listing_rejected', everything, ['in_app'])).toEqual(['in_app']);
    expect(chooseChannels('listing_approved', everything, ['sms', 'push'])).toEqual(['push']);
    expect(
      chooseChannels('listing_rejected', { ...everything, disabled: ['push'] }, ['push']),
    ).toEqual([]);
  });

  it('lets only bans and restrictions ring at night', () => {
    expect(NOTIFICATION_TYPES.filter((type) => defaultPriority(type) === 'high')).toEqual([
      'account_restricted',
      'account_banned',
    ]);
  });
});

describe('messageFor', () => {
  const listingId = '0193b3c4-5e6f-7a8b-9c0d-1e2f3a4b5c6d';
  const until = '2027-02-07T09:00:00.000Z';
  const facts = { title: 'Samsung A15', canRenew: true };
  /** One of each event. The type makes sure that none is forgotten. */
  const EVENTS: { [E in NotificationEvent]: NotificationEvents[E] } = {
    'account.welcome': {},
    'account.limited': { until, reasonCode: 'offensive', origin: 'staff' },
    'account.suspended': { until: null, reasonCode: 'offensive', origin: 'staff' },
    'account.banned': { reasonCode: 'scam_suspected' },
    'account.restored': {},
    'listing.approved': { listingId },
    'listing.rejected': { listingId, reasonCode: 'poor_photos' },
    'listing.removed': { listingId, reasonCode: 'counterfeit', strikes: 1 },
    'listing.auto_hidden': { listingId },
    'listing.expires_soon': { listingId, expiresAt: until },
    'listing.expired': { listingId },
    'appeal.accepted': { listingId },
    'appeal.rejected': { listingId: null },
    'report.resolved': { reportId: listingId, outcome: 'actioned' },
  };
  const message = (event: string, payload: object, listing: typeof facts | null = facts) =>
    messageFor(event, { userId: listingId, ...payload }, listing);

  it.each(Object.entries(EVENTS))('%s, in every language', (event, payload) => {
    const content = message(event, payload)?.content;
    expect(content).toBeDefined();
    if (!content) return;
    expect(NotificationContentSchema.parse(content)).toEqual(content);
    expect({
      type: content.type,
      so: renderNotification(content, 'so'),
      en: renderNotification(content, 'en'),
      ar: renderNotification(content, 'ar'),
    }).toMatchSnapshot();
  });

  it('reaches every type', () => {
    const types = Object.entries(EVENTS).map(
      ([event, payload]) => message(event, payload)?.content.type,
    );
    expect([...new Set(types)].sort()).toEqual([...NOTIFICATION_TYPES].sort());
  });

  it('says things once', () => {
    const limited = { until, reasonCode: 'other', origin: 'strikes' };
    expect(message('account.limited', limited)).toBeNull();
    const removed = { listingId, reasonCode: 'other' };
    expect(message('listing.removed', { ...removed, strikes: 2 })).not.toBeNull();
    expect(message('listing.removed', { ...removed, strikes: 3 })).toBeNull();
  });

  it('keeps automatic rejections in the app: the seller is looking at it', () => {
    const rejected = { listingId, reasonCode: 'prohibited_item' };
    expect(message('listing.rejected', rejected)?.channels).toBeUndefined();
    expect(message('listing.rejected', { ...rejected, automatic: true })?.channels).toEqual([
      'in_app',
    ]);
  });

  it('skips listings that are gone, and refuses what it does not understand', () => {
    expect(message('listing.approved', { listingId }, null)).toBeNull();
    expect(() => message('listing.unknown', { listingId })).toThrow('Unknown notification event');
    expect(() => message('listing.expires_soon', { listingId })).toThrow();
  });
});
