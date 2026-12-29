import { describe, expect, it } from 'vitest';

import {
  NOTIFICATION_CHANNELS_BY_TYPE,
  NOTIFICATION_TYPES,
  NotificationContentSchema,
  RegisterPushTokenBodySchema,
  UpdateNotificationPreferencesBodySchema,
} from './notifications.js';

describe('notification contracts', () => {
  it('has content for every type', () => {
    const types = NotificationContentSchema.options.map((option) => option.shape.type.value);
    expect(types.sort()).toEqual([...NOTIFICATION_TYPES].sort());
  });

  it('sends SMS only for bans and expiry reminders', () => {
    const paid = NOTIFICATION_TYPES.filter((type) =>
      NOTIFICATION_CHANNELS_BY_TYPE[type].includes('sms'),
    );
    expect(paid).toEqual(['listing_expiring', 'account_banned']);
  });

  it.each([
    ['listing_expiring', 'sms', false, true],
    ['listing_approved', 'sms', true, false],
    ['account_banned', 'sms', false, false],
    ['account_strike', 'push', false, false],
    ['account_strike', 'push', true, true],
  ])('preference %s by %s = %s: accepted %s', (type, channel, enabled, accepted) => {
    const body = { preferences: [{ type, channel, enabled }] };
    expect(UpdateNotificationPreferencesBodySchema.safeParse(body).success).toBe(accepted);
  });

  it('takes FCM tokens only', () => {
    const accepts = (token: string) => RegisterPushTokenBodySchema.safeParse({ token }).success;
    expect(accepts('dGVzdA_x-1:APA91bH-abc_DEF123')).toBe(true);
    expect(accepts('short')).toBe(false);
    expect(accepts('has spaces and "quotes" in it, so no')).toBe(false);
  });
});
