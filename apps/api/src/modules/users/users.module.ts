import { Module } from '@nestjs/common';

import { QueueModule } from '../../infra/queue/queue.module.js';
import { AuthModule } from '../auth/index.js';
import { ListingsModule } from '../listings/index.js';
import { MediaModule } from '../media/index.js';
import { ModerationModule } from '../moderation/index.js';

import { AccountDeletionService } from './account-deletion.service.js';
import { AccountExportService } from './account-export.service.js';
import { MeController } from './me.controller.js';
import { ProfileService } from './profile.service.js';

/** The signed-in user's own account: profile, sessions, export, deletion (blueprint §1.6, §3.2). */
@Module({
  imports: [AuthModule, ListingsModule, MediaModule, ModerationModule, QueueModule],
  controllers: [MeController],
  providers: [ProfileService, AccountDeletionService, AccountExportService],
})
export class UsersModule {}
