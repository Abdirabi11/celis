import { Module } from '@nestjs/common';

import { ListingsModule } from '../listings/index.js';
import { ModerationModule } from '../moderation/index.js';

import { ReportsController } from './reports.controller.js';
import { ReportsService } from './reports.service.js';

/** User reports (blueprint §3.2, §4.5, §4.6). */
@Module({
  imports: [ListingsModule, ModerationModule],
  controllers: [ReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}
