import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import {
  AdminReportPageSchema,
  AdminReportSchema,
  AdminReportsQuerySchema,
  AppealDecisionBodySchema,
  AppealSchema,
  CaseClaimSchema,
  CloseCaseBodySchema,
  ErrorResponseSchema,
  ListingDecisionBodySchema,
  ListingDecisionResultSchema,
  ModerationQueueSchema,
  QueueQuerySchema,
  ResolveReportBodySchema,
  SlaMetricsSchema,
  SlaQuerySchema,
} from '@celis/contracts';
import type {
  AdminReport,
  AdminReportPage,
  AdminReportsQuery,
  Appeal,
  AppealDecisionBody,
  CaseClaim,
  CloseCaseBody,
  ListingDecisionBody,
  ListingDecisionResult,
  ModerationQueue,
  QueueQuery,
  ResolveReportBody,
  SlaMetrics,
  SlaQuery,
} from '@celis/contracts';

import { CurrentStaff, StaffOnly } from '../../common/auth/staff.js';

import { AppealsService } from './appeals/appeals.service.js';
import { CasesService } from './cases/cases.service.js';
import { ListingDecisionsService } from './decisions/listing-decisions.service.js';
import { ReportResolutionService } from './reports/report-resolution.service.js';
import { SlaService } from './sla/sla.service.js';

import type { StaffActor } from '../../common/auth/staff.js';

const NOT_FOUND = { status: 404, standardSchema: ErrorResponseSchema };
const conflict = (description: string) => ({
  status: 409,
  standardSchema: ErrorResponseSchema,
  description,
});

/** Daily work of every moderator: the queue, decisions, reports and appeals (blueprint §4.6). */
@ApiTags('admin')
@StaffOnly()
@Controller('admin')
export class ModerationAdminController {
  constructor(
    private readonly cases: CasesService,
    private readonly decisions: ListingDecisionsService,
    private readonly reports: ReportResolutionService,
    private readonly appeals: AppealsService,
    private readonly sla: SlaService,
  ) {}

  @Get('queue')
  @ApiOperation({ summary: 'Open cases, oldest first' })
  @ApiResponse({ status: 200, standardSchema: ModerationQueueSchema })
  queue(
    @CurrentStaff() staff: StaffActor,
    @Query({ schema: QueueQuerySchema }) query: QueueQuery,
  ): Promise<ModerationQueue> {
    return this.cases.queue(staff.id, query);
  }

  @Post('cases/:id/claim')
  @HttpCode(200)
  @ApiOperation({ summary: 'Reserve a case for 10 minutes. Repeat it to get more time' })
  @ApiResponse({ status: 200, standardSchema: CaseClaimSchema })
  @ApiResponse(NOT_FOUND)
  @ApiResponse(conflict('CASE_CLAIMED (details.until), CONFLICT (closed)'))
  claim(
    @CurrentStaff() staff: StaffActor,
    @Param('id', { schema: z.uuid() }) id: string,
  ): Promise<CaseClaim> {
    return this.cases.claim(staff, id);
  }

  @Post('cases/:id/close')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Close a case about a photo or a user without doing anything',
    description: 'Open reports about the user are dismissed. Listings and appeals need a decision.',
  })
  @ApiResponse({ status: 204, description: 'Closed' })
  @ApiResponse(NOT_FOUND)
  @ApiResponse(conflict('CASE_CLAIMED, CONFLICT'))
  close(
    @CurrentStaff() staff: StaffActor,
    @Param('id', { schema: z.uuid() }) id: string,
    @Body({ schema: CloseCaseBodySchema }) { note }: CloseCaseBody,
  ): Promise<void> {
    return this.cases.close(staff, id, note);
  }

  @Post('listings/:id/decision')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Approve, reject or remove a listing',
    description:
      'Closes its case, answers all open reports about it and tells the seller. `remove` gives a strike: the 2nd stops posting for 7 days, the 3rd bans the account. `approve` leaves a listing that is online as it is.',
  })
  @ApiResponse({ status: 200, standardSchema: ListingDecisionResultSchema })
  @ApiResponse(NOT_FOUND)
  @ApiResponse(conflict('CASE_CLAIMED, LISTING_STATE_INVALID, CONFLICT (an appeal is open)'))
  decide(
    @CurrentStaff() staff: StaffActor,
    @Param('id', { schema: z.uuid() }) id: string,
    @Body({ schema: ListingDecisionBodySchema }) body: ListingDecisionBody,
  ): Promise<ListingDecisionResult> {
    return this.decisions.decide(staff, id, body);
  }

  @Get('reports')
  @ApiOperation({ summary: 'Reports by users, oldest first' })
  @ApiResponse({ status: 200, standardSchema: AdminReportPageSchema })
  listReports(
    @Query({ schema: AdminReportsQuerySchema }) query: AdminReportsQuery,
  ): Promise<AdminReportPage> {
    return this.reports.list(query);
  }

  @Post('reports/:id/resolve')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Answer one report',
    description: '`actioned` lowers the trust score of the reported person, once per case.',
  })
  @ApiResponse({ status: 200, standardSchema: AdminReportSchema })
  @ApiResponse(NOT_FOUND)
  @ApiResponse(conflict('CASE_CLAIMED, CONFLICT (answered already)'))
  resolve(
    @CurrentStaff() staff: StaffActor,
    @Param('id', { schema: z.uuid() }) id: string,
    @Body({ schema: ResolveReportBodySchema }) body: ResolveReportBody,
  ): Promise<AdminReport> {
    return this.reports.resolve(staff, id, body);
  }

  @Post('appeals/:id/decision')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Decide an appeal of another moderator’s decision',
    description: '`accept` undoes the decision, its strike and what followed from the strike.',
  })
  @ApiResponse({ status: 200, standardSchema: AppealSchema })
  @ApiResponse({
    status: 403,
    standardSchema: ErrorResponseSchema,
    description: 'APPEAL_NEEDS_OTHER_REVIEWER, SELF_ACTION_NOT_ALLOWED',
  })
  @ApiResponse(NOT_FOUND)
  @ApiResponse(conflict('CASE_CLAIMED, CONFLICT (closed)'))
  decideAppeal(
    @CurrentStaff() staff: StaffActor,
    @Param('id', { schema: z.uuid() }) id: string,
    @Body({ schema: AppealDecisionBodySchema }) body: AppealDecisionBody,
  ): Promise<Appeal> {
    return this.appeals.decide(staff, id, body);
  }

  @Get('metrics/sla')
  @ApiOperation({
    summary: 'How long listings wait for a decision',
    description: 'Counts the time between 08:00 and 23:00 in Mogadishu. Target: 30 minutes.',
  })
  @ApiResponse({ status: 200, standardSchema: SlaMetricsSchema })
  slaMetrics(@Query({ schema: SlaQuerySchema }) { days }: SlaQuery): Promise<SlaMetrics> {
    return this.sla.metrics(days);
  }
}
