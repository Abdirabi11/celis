import { Injectable } from '@nestjs/common';

import {
  isLockedNotification,
  NOTIFICATION_CHANNELS_BY_TYPE,
  NOTIFICATION_TYPES,
  NotificationContentSchema,
} from '@celis/contracts';
import type {
  NotificationPage,
  NotificationPreferences,
  NotificationsQuery,
  ReadNotificationsBody,
  UnreadCount,
  UpdateNotificationPreferencesBody,
} from '@celis/contracts';
import { notificationLink, renderNotification } from '@celis/i18n/notifications';

import { InjectConfig } from '../../config/config.module.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';

import type { AppConfig } from '../../config/env.js';

/** What a user sees and sets: the list in the app, and preferences. */
@Injectable()
export class InboxService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectConfig() private readonly config: AppConfig,
  ) {}

  /** Newest first, in the account's current language. */
  async list(userId: string, { cursor, limit }: NotificationsQuery): Promise<NotificationPage> {
    const [user, rows, unread] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { locale: true } }),
      this.prisma.notification.findMany({
        where: {
          userId,
          channel: 'in_app',
          ...(cursor === undefined ? {} : { id: { lt: cursor } }),
        },
        orderBy: { id: 'desc' },
        take: limit + 1,
      }),
      this.unreadCount(userId),
    ]);
    const page = rows.slice(0, limit);
    return {
      notifications: page.flatMap((row) => {
        const content = NotificationContentSchema.safeParse({
          type: row.type,
          ...(row.payload as object),
        });
        // A type that this version does not know.
        if (!content.success) return [];
        return [
          {
            id: row.id,
            type: content.data.type,
            ...renderNotification(content.data, user.locale),
            link: notificationLink(content.data, this.config.webBaseUrl),
            readAt: row.readAt?.toISOString() ?? null,
            createdAt: row.createdAt.toISOString(),
          },
        ];
      }),
      ...unread,
      nextCursor: rows.length > limit ? (page.at(-1)?.id ?? null) : null,
    };
  }

  async markRead(userId: string, body: ReadNotificationsBody): Promise<UnreadCount> {
    await this.prisma.notification.updateMany({
      where: {
        userId,
        channel: 'in_app',
        readAt: null,
        id: 'ids' in body ? { in: body.ids } : { lte: body.upTo },
      },
      data: { readAt: new Date() },
    });
    return this.unreadCount(userId);
  }

  async preferences(userId: string): Promise<NotificationPreferences> {
    const off = await this.prisma.notificationPreference.findMany({
      where: { userId, enabled: false },
      select: { type: true, channel: true },
    });
    return {
      preferences: NOTIFICATION_TYPES.flatMap((type) => {
        const locked = isLockedNotification(type);
        return NOTIFICATION_CHANNELS_BY_TYPE[type].map((channel) => ({
          type,
          channel,
          enabled: locked || !off.some((row) => row.type === type && row.channel === channel),
          locked,
        }));
      }),
    };
  }

  async updatePreferences(
    userId: string,
    { preferences }: UpdateNotificationPreferencesBody,
  ): Promise<NotificationPreferences> {
    await this.prisma.$transaction(
      preferences.map(({ type, channel, enabled }) =>
        this.prisma.notificationPreference.upsert({
          where: { userId_type_channel: { userId, type, channel } },
          create: { userId, type, channel, enabled },
          update: { enabled },
        }),
      ),
    );
    return this.preferences(userId);
  }

  private async unreadCount(userId: string): Promise<UnreadCount> {
    return {
      unreadCount: await this.prisma.notification.count({
        where: { userId, channel: 'in_app', readAt: null },
      }),
    };
  }
}
