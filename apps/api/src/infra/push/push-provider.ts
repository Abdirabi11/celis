export interface PushMessage {
  /** FCM registration token of one installation. */
  token: string;
  title: string;
  body: string;
  /** Strings only (FCM). The app reads them when the message is tapped. */
  data: Record<string, string>;
  /** Opened by browsers; must be https to be used. */
  webUrl: string;
  /** Sending the same tag again replaces the message on the phone. */
  tag: string;
  isUrgent: boolean;
  /** After this the message is pointless. */
  ttlSec: number;
}

/**
 * invalid_token: the app was uninstalled, or the token belongs to another project.
 * retry: try again later. rejected: trying again will not help.
 */
export type PushFailure = 'invalid_token' | 'retry' | 'rejected';

/** `message` is safe to log: no token, no text. */
export class PushSendError extends Error {
  constructor(
    readonly kind: PushFailure,
    message: string,
  ) {
    super(message);
    this.name = 'PushSendError';
  }
}

/** Sends one push message to one device. Implementations never log tokens or texts. */
export abstract class PushProvider {
  abstract send(message: PushMessage): Promise<void>;
}

/** Without credentials. Nothing chooses the push channel then (config.push.fcm is null). */
export class DisabledPushProvider extends PushProvider {
  send(): Promise<void> {
    return Promise.reject(new PushSendError('rejected', 'push is not configured'));
  }
}
