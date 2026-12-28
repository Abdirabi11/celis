import { Module } from '@nestjs/common';

import { BannedTermsService } from './banned-terms/banned-terms.service.js';

/** Moderation module (blueprint §4.1, §4.6). So far only the banned-term check; cases: Prompt 11. */
@Module({ providers: [BannedTermsService], exports: [BannedTermsService] })
export class ModerationModule {}
