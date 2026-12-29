import { Injectable, Logger } from '@nestjs/common';

import { NotificationContentSchema, parsePhone } from '@celis/contracts';
import type { NotificationContent } from '@celis/contracts';
import {
  notificationLink,
  renderNotification,
  renderNotificationEmail,
  renderNotificationSms,
} from '@celis/i18n/notifications';

import { InjectConfig } from '../../../config/config.module.js';
import { EmailProvider } from '../../../infra/email/email-provider.js';
import { PrismaService } from '../../../infra/prisma/prisma.service.js';
import { PushProvider, PushSendError } from '../../../infra/push/push-provider.js';
import { SmsDeliveryError, SmsRouter } from '../../auth/index.js';
import { isDisturbing, NotificationService } from '../core/notification.service.js';
import { PushTokensService } from '../core/push-tokens.service.js';
import { quietUntil } from '../core/quiet-hours.js';

import { isCurrent } from './is-current.js';

import type { AppConfig } from '../../../config/env.js';
import type { Notification, User } from '../../../generated/prisma/client.js';
import type { PushTarget } from '../core/push-tokens.service.js';

/** Trying again will not help. */
export class PermanentDeliveryError extends Error {
  override readonly name = 'PermanentDeliveryError';
}

/** Which devices got a push message, kept between tries. */
export interface PushProgress {
  delivered: readonly string[];
  save(delivered: string[]): Promise<void>;
}

type Row = Notification & { user: User };
type Outcome = 'sent' | { skipped: string };

/** A worker that dies again and again on the same message must not do so forever. */
const MAX_STARTS = 20;
const DAY_SEC = 86_400;

/** Sends one stored notification through its channel. Errors never contain an address or text. */
@Injectable()
export class NotificationDeliveryService {
  private readonly logger = new Logger('NotificationDelivery');

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationService,
    private readonly pushTokens: PushTokensService,
    private readonly push: PushProvider,
    private readonly sms: SmsRouter,
    private readonly email: EmailProvider,
    @InjectConfig() private readonly config: AppConfig,
  ) {}

  /** Throws when it did not work; safe to repeat. */
  async deliver(id: string, progress: PushProgress, now = new Date()): Promise<void> {
    const row = await this.prisma.notification.findUnique({
      where: { id },
      include: { user: true },
    });
    if (row?.status !== 'pending') return;
    const quiet = row.isUrgent || !isDisturbing(row.channel) ? null : quietUntil(now);
    if (quiet) {
      // Retried or delayed into the night. The sweep queues it again in the morning.
      await this.prisma.notification.update({ where: { id }, data: { sendAfter: quiet } });
      return;
    }
    if (row.attempts >= MAX_STARTS) throw new PermanentDeliveryError('started too often');
    await this.prisma.notification.update({ where: { id }, data: { attempts: { increment: 1 } } });

    const content = NotificationContentSchema.parse({
      type: row.type,
      ...(row.payload as object),
    });
    const listingId = 'listingId' in content ? content.listingId : null;
    const listing = listingId
      ? await this.prisma.listing.findUnique({
          where: { id: listingId },
          select: { status: true, expiresAt: true },
        })
      : null;
    const outcome = isCurrent(content, row.user, listing, now)
      ? await this.sendBy(row, content, progress, now)
      : { skipped: 'no longer true' };
    await this.prisma.notification.updateMany({
      where: { id, status: 'pending' },
      data:
        outcome === 'sent'
          ? { status: 'sent', sentAt: new Date(), lastError: null }
          : { status: 'skipped', lastError: outcome.skipped },
    });
  }

  /** After the last try. */
  async giveUp(id: string, reason: string): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { id, status: 'pending' },
      data: { status: 'failed', lastError: reason.slice(0, 500) },
    });
    this.logger.error({ notificationId: id, reason }, 'Gave up on a notification');
  }

  private sendBy(
    row: Row,
    content: NotificationContent,
    progress: PushProgress,
    now: Date,
  ): Promise<Outcome> {
    switch (row.channel) {
      case 'push':
        return this.sendPush(row, content, progress, now);
      case 'sms':
        return this.sendSms(row, content);
      case 'email':
        return this.sendEmail(row, content);
      case 'in_app':
        return Promise.resolve('sent');
    }
  }

  private async sendPush(
    row: Row,
    content: NotificationContent,
    progress: PushProgress,
    now: Date,
  ): Promise<Outcome> {
    const { title, body } = renderNotification(content, row.user.locale);
    const link = notificationLink(content, this.config.webBaseUrl);
    const delivered = new Set(progress.delivered);
    const targets = await this.pushTokens.reachable(row.userId);
    const failures: PushSendError[] = [];
    const send = async (target: PushTarget) => {
      try {
        await this.push.send({
          token: target.token,
          title,
          body,
          data: {
            notificationId: row.id,
            type: row.type,
            ...(link ? { url: link.app, webUrl: link.web } : {}),
          },
          webUrl: link?.web ?? this.config.webBaseUrl,
          tag: row.eventId,
          isUrgent: row.isUrgent,
          ttlSec: DAY_SEC,
        });
        delivered.add(target.id);
      } catch (error) {
        if (!(error instanceof PushSendError)) throw error;
        if (error.kind === 'invalid_token') await this.pushTokens.prune(target);
        else failures.push(error);
      }
    };
    await Promise.all(targets.filter((target) => !delivered.has(target.id)).map(send));

    const retry = failures.find((failure) => failure.kind === 'retry');
    if (retry) {
      await progress.save([...delivered]);
      throw retry;
    }
    if (delivered.size > 0) return 'sent';
    if (failures[0]) throw new PermanentDeliveryError(failures[0].message);
    // Every token was dead: the app is gone. Now a reminder may cost an SMS.
    const { type, ...payload } = content;
    await this.notifications.send(row.userId, type, payload, {
      channels: ['sms'],
      eventId: row.eventId,
      now,
    });
    return { skipped: 'no reachable device' };
  }

  private async sendSms(row: Row, content: NotificationContent): Promise<Outcome> {
    const address = await this.addressOf(row.userId, 'phone');
    if (address === null) return { skipped: 'no verified phone' };
    const phone = parsePhone(address);
    if (!phone.ok) return { skipped: 'phone not supported' };
    const { locale } = row.user;
    const text = renderNotificationSms(content, locale, this.config.webBaseUrl);
    try {
      await this.sms.send(address, text, {
        purpose: 'transactional',
        reference: row.id,
        operator: phone.operator,
      });
    } catch (error) {
      if (error instanceof SmsDeliveryError && error.attempts.length === 0) {
        throw new PermanentDeliveryError(error.message);
      }
      throw error;
    }
    return 'sent';
  }

  private async sendEmail(row: Row, content: NotificationContent): Promise<Outcome> {
    const address = await this.addressOf(row.userId, 'email');
    if (address === null) return { skipped: 'no verified email' };
    await this.email.send({
      ...renderNotificationEmail(content, row.user.locale, this.config.webBaseUrl),
      to: address,
      // The provider drops a second email with the same reference.
      reference: row.id,
    });
    return 'sent';
  }

  private async addressOf(userId: string, type: 'phone' | 'email'): Promise<string | null> {
    const identity = await this.prisma.userIdentity.findFirst({
      where: { userId, type, verifiedAt: { not: null } },
      orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
      select: { valueNormalized: true },
    });
    return identity?.valueNormalized ?? null;
  }
}
