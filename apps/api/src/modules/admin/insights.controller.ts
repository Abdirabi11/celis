import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';

import {
  AuditLogPageSchema,
  AuditLogQuerySchema,
  DashboardMetricsSchema,
  DashboardQuerySchema,
  ErrorResponseSchema,
} from '@celis/contracts';
import type {
  AuditLogPage,
  AuditLogQuery,
  DashboardMetrics,
  DashboardQuery,
} from '@celis/contracts';

import { StaffOnly } from '../../common/auth/staff.js';

import { AuditLogService } from './audit-log/audit-log.service.js';
import { DashboardService } from './metrics/dashboard.service.js';

const INVALID = { status: 400, standardSchema: ErrorResponseSchema };

/** Read-only: how the marketplace is doing, and who changed what. */
@ApiTags('admin')
@StaffOnly()
@Controller('admin')
export class InsightsController {
  constructor(
    private readonly dashboard: DashboardService,
    private readonly auditLog: AuditLogService,
  ) {}

  @Get('metrics/dashboard')
  @ApiOperation({
    summary: 'Listings, moderation, reports and sign-in codes of the last days',
    description: 'Up to 5 minutes old: see `generatedAt`.',
  })
  @ApiResponse({ status: 200, standardSchema: DashboardMetricsSchema })
  @ApiResponse(INVALID)
  metrics(
    @Query({ schema: DashboardQuerySchema }) { days }: DashboardQuery,
  ): Promise<DashboardMetrics> {
    return this.dashboard.metrics(days);
  }

  @StaffOnly('admin')
  @Get('audit-log')
  @ApiOperation({ summary: 'Who did what, newest first' })
  @ApiResponse({ status: 200, standardSchema: AuditLogPageSchema })
  @ApiResponse(INVALID)
  audit(@Query({ schema: AuditLogQuerySchema }) query: AuditLogQuery): Promise<AuditLogPage> {
    return this.auditLog.list(query);
  }
}
