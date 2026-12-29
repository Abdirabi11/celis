import { Module } from '@nestjs/common';

import { AuditModule } from '../../common/audit/audit.service.js';

import { BannedTermsService } from './banned-terms/banned-terms.service.js';
import { ModerationCasesService } from './moderation-cases.service.js';

/** Moderation module (blueprint §4.1, §4.6). Banned terms and cases; decisions about them: modules/admin. */
@Module({
  imports: [AuditModule],
  providers: [BannedTermsService, ModerationCasesService],
  exports: [BannedTermsService, ModerationCasesService],
})
export class ModerationModule {}
