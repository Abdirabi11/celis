import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';

import {
  CreateReportBodySchema,
  ErrorResponseSchema,
  MyReportsQuerySchema,
  ReportPageSchema,
  ReportSchema,
} from '@celis/contracts';
import type { CreateReportBody, MyReportsQuery, Report, ReportPage } from '@celis/contracts';

import { CurrentUser } from '../../common/auth/auth.decorators.js';
import { Idempotent } from '../../common/idempotency/idempotent.decorator.js';
import { RATE_LIMIT_POLICIES, RateLimit } from '../../common/rate-limit/index.js';

import { ReportsService } from './reports.service.js';

import type { AuthenticatedUser } from '../../common/request-context/request-context.js';

@ApiTags('safety')
@ApiBearerAuth()
@Controller()
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Post('reports')
  @Idempotent('report.create')
  @RateLimit({ ...RATE_LIMIT_POLICIES.report, key: 'user' })
  @ApiOperation({
    summary: 'Report a listing or a user',
    description:
      'While your report is open, reporting the same thing again returns the first report.',
  })
  @ApiResponse({ status: 201, standardSchema: ReportSchema })
  @ApiResponse({ status: 400, standardSchema: ErrorResponseSchema })
  @ApiResponse({
    status: 403,
    standardSchema: ErrorResponseSchema,
    description: 'SELF_ACTION_NOT_ALLOWED',
  })
  @ApiResponse({ status: 404, standardSchema: ErrorResponseSchema })
  @ApiResponse({ status: 429, standardSchema: ErrorResponseSchema })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: CreateReportBodySchema }) body: CreateReportBody,
  ): Promise<Report> {
    return this.reports.create(user.id, body);
  }

  @Get('me/reports')
  @ApiOperation({ summary: 'Your reports and what became of them, newest first' })
  @ApiResponse({ status: 200, standardSchema: ReportPageSchema })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: MyReportsQuerySchema }) query: MyReportsQuery,
  ): Promise<ReportPage> {
    return this.reports.listMine(user.id, query);
  }
}
