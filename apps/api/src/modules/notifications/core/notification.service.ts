import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';

import { NotificationContentSchema } from '@celis/contracts';
import type { NotificationChannel, NotificationPayload, NotificationType } from '@celis/contracts';

import { uuidv7 } from '../../../common/ids/uuidv7.js';
import { InjectConfig } from '../../../config/config.module.js';
import { PrismaService } from '../../../infra/prisma/prisma.service.js';
import { QUEUES } from '../../../infra/queue/queue.module.js';

import { chooseChannels, defaultPriority } from './choose-channels.js';
import { PushTokensService } from './push-tokens.service.js';
import { quietUntil } from './quiet-hours.js';

import type { AppConfig } from '../../../config/env.js';
import type { Priority, Recipient } from './choose-channels.js';
import type { Queue } from 'bullmq';

export const DELIVER_JOB = 'notification.deliver';

export interface DeliverJob {
  notificationId: string;
  /** Push: devices that have it already, so that a retry does not ring twice. */
  delivered?: string[];
}

export interface SendOptions {
  /** Only these, as far as the type and the user's preferences allow. */
  channels?: readonly NotificationChannel[] | undefined;
  /** high: also at night. Default: by type. */
  priority?: Priority | undefined;
  /** Sending the same event again adds nothing. */
  eventId?: string | undefined;
  now?: Date;
}

const ENQUEUE_TIMEOUT_MS = 2_000;
const SWEEP_BATCH = 500;
/** SMS are paid: fewer tries. Pauses: 15 s, 30 s, 1 min, 2 min … */
const ATTEMPTS: Record<NotificationChannel, number> = { in_app: 1, push: 6, email: 6, sms: 3 };

/**
 * The one way to tell a user something. Inside a transaction, use
 * queueNotifications() (src/common/events) instead: the worker calls `send` for it.
 */
@Injectable()
export class NotificationService {
  private readonly logger = new Logger('Notifications');
  private readonly isPushEnabled: boolean;

  constructor(
    private readonly prisma: PrismaService,
    private readonly pushTokens: PushTokensService,
    @InjectQueue(QUEUES.notifications) private readonly queue: Queue<DeliverJob>,
    @InjectConfig() config: AppConfig,
  ) {
    this.isPushEnabled = config.push.fcm !== null;
  }

  /**
   * Stores one row per channel and hands them to the queue. The rows are the
   * truth: if Redis is down, the worker's sweep queues them later.
   */
  async send<T extends NotificationType>(
    userId: string,
    type: T,
    payload: NotificationPayload<T>,
    options: SendOptions = {},
  ): Promise<NotificationChannel[]> {
    const { priority = defaultPriority(type), eventId = uuidv7(), now = new Date() } = options;
    // Also removes fields that do not belong there.
    const { type: _type, ...content } = NotificationContentSchema.parse({ type, ...payload });
    const recipient = await this.recipient(userId, type);
    if (!recipient) return [];
    let channels = chooseChannels(type, recipient, options.channels);
    if (channels.includes('sms') && (await this.hadSmsToday(userId, type, eventId, now))) {
      channels = channels.filter((channel) => channel !== 'sms');
    }
    if (channels.length === 0) return [];

    const quiet = priority === 'high' ? null : quietUntil(now);
    const rows = channels.map((channel) => ({
      id: uuidv7(),
      eventId,
      userId,
      type,
      payload: content,
      channel,
      isUrgent: priority === 'high',
      sendAfter: (isDisturbing(channel) ? quiet : null) ?? now,
      ...(channel === 'in_app' ? { status: 'sent' as const, sentAt: now } : {}),
    }));
    await this.prisma.notification.createMany({ data: rows, skipDuplicates: true });
    const due = await this.prisma.notification.findMany({
      where: { eventId, status: 'pending', sendAfter: { lte: now } },
      select: { id: true, channel: true },
    });
    await this.enqueue(due);
    return channels;
  }

  /** Queues everything whose time has come: deferred by quiet hours, or lost with Redis. */
  async enqueueDue(now = new Date()): Promise<number> {
    const due = await this.prisma.notification.findMany({
      where: { status: 'pending', sendAfter: { lte: now } },
      orderBy: { sendAfter: 'asc' },
      take: SWEEP_BATCH,
      select: { id: true, channel: true },
    });
    return (await this.enqueue(due)) ? due.length : 0;
  }

  private async enqueue(rows: { id: string; channel: NotificationChannel }[]): Promise<boolean> {
    if (rows.length === 0) return true;
    let timer: NodeJS.Timeout | undefined;
    try {
      const added = this.queue.addBulk(
        rows.map(({ id, channel }) => ({
          name: DELIVER_JOB,
          data: { notificationId: id },
          opts: {
            // A job that exists already, also one waiting for its next try, is not added again.
            jobId: id,
            attempts: ATTEMPTS[channel],
            backoff: { type: 'exponential', delay: 15_000 },
            removeOnComplete: true,
            removeOnFail: true,
          },
        })),
      );
      const timeout = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new Error('Redis did not answer'));
        }, ENQUEUE_TIMEOUT_MS);
      });
      await Promise.race([added, timeout]);
      return true;
    } catch (error) {
      this.logger.warn({ err: error, count: rows.length }, 'Notifications wait for the next sweep');
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  private async recipient(userId: string, type: NotificationType): Promise<Recipient | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        status: true,
        identities: { where: { verifiedAt: { not: null } }, select: { type: true } },
        notificationPrefs: { where: { type, enabled: false }, select: { channel: true } },
      },
    });
    if (!user || user.status === 'deleted') return null;
    const has = (identity: 'phone' | 'email') => user.identities.some((i) => i.type === identity);
    return {
      disabled: user.notificationPrefs.map((row) => row.channel),
      hasVerifiedEmail: has('email'),
      hasVerifiedPhone: has('phone'),
      hasPushToken: this.isPushEnabled && (await this.pushTokens.reachable(userId)).length > 0,
    };
  }

  /** Ten listings that expire on one day are one SMS, not ten. */
  private async hadSmsToday(
    userId: string,
    type: NotificationType,
    eventId: string,
    now: Date,
  ): Promise<boolean> {
    if (type !== 'listing_expiring') return false;
    const recent = await this.prisma.notification.count({
      where: {
        userId,
        type,
        channel: 'sms',
        eventId: { not: eventId },
        status: { in: ['pending', 'sent'] },
        createdAt: { gt: new Date(now.getTime() - 86_400_000) },
      },
    });
    return recent > 0;
  }
}

/** Makes a sound: waits for the morning. */
export const isDisturbing = (channel: NotificationChannel): boolean =>
  channel === 'push' || channel === 'sms';
