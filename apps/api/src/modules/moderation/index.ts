// Public API of the moderation module. Other modules import ONLY from this file
// (enforced by the celis/module-boundaries ESLint rule).
export { BannedTermsService } from './banned-terms/banned-terms.service.js';
export { ModerationModule } from './moderation.module.js';
export { ModerationCasesService } from './moderation-cases.service.js';
export type { TermMatcher } from './banned-terms/term-matcher.js';
