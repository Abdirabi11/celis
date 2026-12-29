import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';

import {
  ErrorResponseSchema,
  NotificationPageSchema,
  NotificationPreferencesSchema,
  NotificationsQuerySchema,
  ReadNotificationsBodySchema,
  RegisterPushTokenBodySchema,
  UnreadCountSchema,
  UpdateNotificationPreferencesBodySchema,
} from '@celis/contracts';
import type {
  NotificationPage,
  NotificationPreferences,
  NotificationsQuery,
  ReadNotificationsBody,
  RegisterPushTokenBody,
  UnreadCount,
  UpdateNotificationPreferencesBody,
} from '@celis/contracts';

import { CurrentUser } from '../../common/auth/auth.decorators.js';
import { RateLimit } from '../../common/rate-limit/index.js';

import { PushTokensService } from './core/push-tokens.service.js';
import { InboxService } from './inbox.service.js';

import type { AuthenticatedUser } from '../../common/request-context/request-context.js';

const HOUR = 3600;

@ApiTags('notifications')
@ApiBearerAuth()
@ApiResponse({ status: 401, standardSchema: ErrorResponseSchema })
@Controller('me')
export class NotificationsController {
  constructor(
    private readonly inbox: InboxService,
    private readonly pushTokens: PushTokensService,
  ) {}

  @Get('notifications')
  @Header('cache-control', 'no-store')
  @ApiOperation({ summary: 'Notifications in the app, newest first, in the account’s language' })
  @ApiResponse({ status: 200, standardSchema: NotificationPageSchema })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: NotificationsQuerySchema }) query: NotificationsQuery,
  ): Promise<NotificationPage> {
    return this.inbox.list(user.id, query);
  }

  @Post('notifications/read')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Mark notifications as read',
    description: 'Either `ids`, or `upTo`: that one and everything older.',
  })
  @ApiResponse({ status: 200, standardSchema: UnreadCountSchema })
  @ApiResponse({ status: 400, standardSchema: ErrorResponseSchema })
  read(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: ReadNotificationsBodySchema }) body: ReadNotificationsBody,
  ): Promise<UnreadCount> {
    return this.inbox.markRead(user.id, body);
  }

  @Post('push-tokens')
  @HttpCode(204)
  @RateLimit({ key: 'user', bucket: 'push-token', limit: 60, windowSec: HOUR })
  @ApiOperation({
    summary: 'Turn on push for this device',
    description:
      'Send the FCM registration token after each sign-in and whenever it changes. It replaces the earlier token of this device. Signing out stops push.',
  })
  @ApiResponse({ status: 204, description: 'Saved' })
  @ApiResponse({ status: 400, standardSchema: ErrorResponseSchema })
  register(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: RegisterPushTokenBodySchema }) { token }: RegisterPushTokenBody,
  ): Promise<void> {
    return this.pushTokens.register(user, token);
  }

  @Delete('push-tokens')
  @HttpCode(204)
  @ApiOperation({ summary: 'Turn off push for this device' })
  @ApiResponse({ status: 204, description: 'Removed' })
  unregister(@CurrentUser() user: AuthenticatedUser): Promise<void> {
    return this.pushTokens.remove(user);
  }

  @Get('notification-preferences')
  @Header('cache-control', 'no-store')
  @ApiOperation({ summary: 'Which notifications arrive where' })
  @ApiResponse({ status: 200, standardSchema: NotificationPreferencesSchema })
  preferences(@CurrentUser() user: AuthenticatedUser): Promise<NotificationPreferences> {
    return this.inbox.preferences(user.id);
  }

  @Patch('notification-preferences')
  @RateLimit({ key: 'user', bucket: 'notification-preferences', limit: 60, windowSec: HOUR })
  @ApiOperation({
    summary: 'Change some of them',
    description: 'Notices about warnings, limits and bans (`locked`) cannot be turned off.',
  })
  @ApiResponse({ status: 200, standardSchema: NotificationPreferencesSchema })
  @ApiResponse({ status: 400, standardSchema: ErrorResponseSchema })
  updatePreferences(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: UpdateNotificationPreferencesBodySchema })
    body: UpdateNotificationPreferencesBody,
  ): Promise<NotificationPreferences> {
    return this.inbox.updatePreferences(user.id, body);
  }
}
