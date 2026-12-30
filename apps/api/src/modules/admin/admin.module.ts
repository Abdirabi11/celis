import { Module } from '@nestjs/common';

import { AuditModule } from '../../common/audit/audit.service.js';
import { AuthModule } from '../auth/index.js';
import { ListingsModule } from '../listings/index.js';
import { MediaModule } from '../media/index.js';
import { ModerationModule } from '../moderation/index.js';
import { TrustModule } from '../trust/index.js';

import { AppealsController } from './appeals/appeals.controller.js';
import { AppealsService } from './appeals/appeals.service.js';
import { AuditLogService } from './audit-log/audit-log.service.js';
import { BannedTermsController } from './banned-terms/banned-terms.controller.js';
import { CasesService } from './cases/cases.service.js';
import { ListingDecisionsService } from './decisions/listing-decisions.service.js';
import { InsightsController } from './insights.controller.js';
import { DashboardService } from './metrics/dashboard.service.js';
import { ModerationAdminController } from './moderation-admin.controller.js';
import { ReportGroupsService } from './reports/report-groups.service.js';
import { ReportResolutionService } from './reports/report-resolution.service.js';
import { ListingReviewService } from './review/listing-review.service.js';
import { SanctionsService } from './sanctions/sanctions.service.js';
import { UserStatusService } from './sanctions/user-status.service.js';
import { SlaService } from './sla/sla.service.js';
import { AdminUsersController } from './users/admin-users.controller.js';
import { AdminUsersService } from './users/admin-users.service.js';

/** The moderation backend (blueprint §4.6). The job that ends suspensions is in sanctions/. */
@Module({
  imports: [AuditModule, AuthModule, ListingsModule, MediaModule, ModerationModule, TrustModule],
  controllers: [
    ModerationAdminController,
    AdminUsersController,
    BannedTermsController,
    AppealsController,
    InsightsController,
  ],
  providers: [
    AuditLogService,
    DashboardService,
    AdminUsersService,
    AppealsService,
    CasesService,
    ListingDecisionsService,
    ListingReviewService,
    ReportGroupsService,
    ReportResolutionService,
    SanctionsService,
    SlaService,
    UserStatusService,
  ],
})
export class AdminModule {}
