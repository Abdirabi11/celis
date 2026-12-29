import { Module } from '@nestjs/common';

import { TrustModule } from '../trust/index.js';

import { BlocksController } from './blocks.controller.js';
import { BlocksService } from './blocks.service.js';

/** Blocking users (blueprint §4.5). */
@Module({
  imports: [TrustModule],
  controllers: [BlocksController],
  providers: [BlocksService],
  exports: [BlocksService],
})
export class BlocksModule {}
