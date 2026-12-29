import { IntlMessageFormat } from 'intl-messageformat';
import { describe, expect, it } from 'vitest';

import {
  formatDate,
  NOTIFICATION_MESSAGES,
  notificationLink,
  renderNotification,
  renderNotificationEmail,
  renderNotificationSms,
} from './notifications.js';

import { LOCALES, MODERATION_REASONS } from './index.js';

import type { Locale, ModerationReason } from './index.js';
import type { NotificationCopy, RenderableNotification } from './notifications.js';

const WEB = 'https://celis.so';
const listingId = '0193b3c4-5e6f-7a8b-9c0d-1e2f3a4b5c6d';
const listing = { listingId, title: 'Samsung A15' };
const at = '2027-01-30T21:30:00.000Z';

/** Every type, with every branch of its texts. */
const EXAMPLES: RenderableNotification[] = [
  { type: 'listing_approved', ...listing },
  { type: 'listing_rejected', ...listing, reasonCode: 'poor_photos' },
  { type: 'listing_expiring', ...listing, expiresAt: at, canRenew: true },
  { type: 'listing_expiring', ...listing, expiresAt: at, canRenew: false },
  { type: 'listing_expired', ...listing, canRenew: true },
  { type: 'listing_expired', ...listing, canRenew: false },
  { type: 'listing_auto_hidden', ...listing },
  { type: 'report_resolved', outcome: 'actioned' },
  { type: 'report_resolved', outcome: 'dismissed' },
  { type: 'account_strike', ...listing, reasonCode: 'counterfeit', strikes: 1 },
  { type: 'account_strike', ...listing, reasonCode: 'counterfeit', strikes: 2 },
  { type: 'account_restricted', kind: 'limited', reasonCode: 'offensive', until: null },
  { type: 'account_restricted', kind: 'suspended', reasonCode: 'offensive', until: at },
  { type: 'account_banned', reasonCode: 'scam_suspected' },
  { type: 'account_restored' },
  { type: 'appeal_decided', outcome: 'accepted', listingId },
  { type: 'appeal_decided', outcome: 'rejected', listingId: null },
  { type: 'welcome' },
];

type Part = ReturnType<IntlMessageFormat['getAst']>[number];

/** Names of all arguments with their branches, e.g. `canRenew:other,yes`. */
function argumentsOf(message: string): string[] {
  const found = new Set<string>();
  const visit = (parts: Part[]) => {
    for (const part of parts) {
      // Plain text, or "#" in a plural.
      if (!('value' in part) || (part as { type: number }).type === 0) continue;
      if ('options' in part) {
        found.add(`${part.value}:${Object.keys(part.options).sort().join()}`);
        for (const option of Object.values(part.options)) visit(option.value);
      } else {
        found.add(part.value);
      }
    }
  };
  visit(new IntlMessageFormat(message, 'en', undefined, { ignoreTag: true }).getAst());
  return [...found].sort();
}

describe('notification texts', () => {
  it('covers every type in the examples', () => {
    expect([...new Set(EXAMPLES.map((example) => example.type))].sort()).toEqual(
      Object.keys(NOTIFICATION_MESSAGES).sort(),
    );
  });

  it.each(Object.entries(NOTIFICATION_MESSAGES))(
    '%s has the same texts, placeholders and branches in every language',
    (_type, byLocale) => {
      expect(Object.keys(byLocale).sort()).toEqual([...LOCALES].sort());
      const shape = (copy: NotificationCopy) =>
        Object.fromEntries(
          Object.entries(copy).map(([field, text]) => {
            expect(String(text).trim()).not.toBe('');
            return [field, argumentsOf(String(text))];
          }),
        );
      expect(shape(byLocale.so)).toEqual(shape(byLocale.en));
      expect(shape(byLocale.ar)).toEqual(shape(byLocale.en));
    },
  );

  it.each(LOCALES)('%s: every text', (locale) => {
    const rendered = EXAMPLES.map((example) => {
      const { title, body } = renderNotification(example, locale);
      const sms = NOTIFICATION_MESSAGES[example.type][locale].sms;
      return [
        example.type,
        title,
        body,
        ...(sms === undefined ? [] : [renderNotificationSms(example, locale, WEB)]),
      ];
    });
    expect(JSON.stringify(rendered)).not.toMatch(/[{}]|undefined|null/);
    expect(rendered).toMatchSnapshot();
  });

  it.each(LOCALES)('%s: SMS texts stay cheap with every reason', (locale: Locale) => {
    const reasons = Object.keys(MODERATION_REASONS) as ModerationReason[];
    const texts = [
      ...EXAMPLES.filter(({ type }) => type === 'listing_expiring'),
      ...reasons.map((reasonCode) => ({ type: 'account_banned' as const, reasonCode })),
    ].map((content) => renderNotificationSms(content, locale, WEB));
    for (const text of texts) {
      expect(text.startsWith('Celis')).toBe(true);
      expect(text.length, text).toBeLessThanOrEqual(locale === 'ar' ? 134 : 160);
      // One special character would double the price: phones then use UCS-2.
      if (locale !== 'ar') expect(text).toMatch(/^[\x20-\x7e]+$/);
    }
    expect(() => renderNotificationSms({ type: 'welcome' }, locale, WEB)).toThrow('no SMS text');
  });

  it('does not read placeholders or HTML in a listing title', () => {
    const title = `{reason} <b>TV</b> & 'x'`;
    const content = { type: 'listing_approved', listingId, title } as const;
    expect(renderNotification(content, 'en').body).toContain(title);
    const email = renderNotificationEmail(content, 'en', WEB);
    expect(email.html).toContain('{reason} &lt;b&gt;TV&lt;/b&gt; &amp; &#39;x&#39;');
    expect(email.html).not.toContain('<b>TV');
  });

  it('links to the listing, in the app and on the web', () => {
    const content = { type: 'listing_approved', ...listing } as const;
    expect(notificationLink(content, WEB)).toEqual({
      app: `celis://listing/${listingId}`,
      web: `${WEB}/listings/${listingId}`,
    });
    expect(notificationLink({ type: 'welcome' }, WEB)).toBeNull();
    const email = renderNotificationEmail(content, 'ar', WEB);
    expect(email.html).toContain('dir="rtl"');
    expect(email.text).toContain(`${WEB}/listings/${listingId}`);
    expect(renderNotificationEmail({ type: 'welcome' }, 'en', WEB).text).toContain(WEB);
  });

  it('uses the date in Mogadishu', () => {
    expect(formatDate('2027-01-30T20:59:59.000Z')).toBe('30/01/2027');
    expect(formatDate('2027-01-30T21:00:00.000Z')).toBe('31/01/2027');
  });
});
