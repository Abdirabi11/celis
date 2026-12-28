import { Module } from '@nestjs/common';

import { BannedTermsService } from './banned-terms/banned-terms.service.js';
import { ModerationCasesService } from './moderation-cases.service.js';

/** Moderation module (blueprint §4.1, §4.6). So far the banned-term check and opening cases; decisions: Prompt 11. */
@Module({
  providers: [BannedTermsService, ModerationCasesService],
  exports: [BannedTermsService, ModerationCasesService],
})
export class ModerationModule {}
