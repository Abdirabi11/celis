import { isLockedNotification, NOTIFICATION_CHANNELS_BY_TYPE } from '@celis/contracts';
import type { NotificationChannel, NotificationType } from '@celis/contracts';

export type Priority = 'normal' | 'high';

/** These also arrive at night. */
const URGENT_TYPES: readonly NotificationType[] = ['account_banned', 'account_restricted'];

export const defaultPriority = (type: NotificationType): Priority =>
  URGENT_TYPES.includes(type) ? 'high' : 'normal';

export interface Recipient {
  /** Channels turned off for this type. */
  disabled: readonly NotificationChannel[];
  hasVerifiedEmail: boolean;
  hasVerifiedPhone: boolean;
  /** An installation we can reach. false while push is not configured. */
  hasPushToken: boolean;
}

/** `requested`: only consider these. Preferences apply all the same. */
export function chooseChannels(
  type: NotificationType,
  { disabled, hasVerifiedEmail, hasVerifiedPhone, hasPushToken }: Recipient,
  requested?: readonly NotificationChannel[],
): NotificationChannel[] {
  const canReach: Record<NotificationChannel, boolean> = {
    in_app: true,
    push: hasPushToken,
    email: hasVerifiedEmail,
    // The only replacement for push we pay for; a ban goes out in any case.
    sms: hasVerifiedPhone && (type !== 'listing_expiring' || !hasPushToken),
  };
  return NOTIFICATION_CHANNELS_BY_TYPE[type].filter(
    (channel) =>
      canReach[channel] &&
      (requested?.includes(channel) ?? true) &&
      (isLockedNotification(type) || !disabled.includes(channel)),
  );
}
