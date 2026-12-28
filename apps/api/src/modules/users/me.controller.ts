import { Body, Controller, Delete, Get, Header, HttpCode, Param, Patch, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import {
  AccountExportSchema,
  ERROR_CODES,
  ErrorResponseSchema,
  MeSchema,
  SessionListSchema,
  UpdateMeBodySchema,
} from '@celis/contracts';
import type { AccountExport, Me, SessionList, UpdateMeBody } from '@celis/contracts';

import { AUDIT_ACTIONS, AuditService } from '../../common/audit/audit.service.js';
import { CurrentUser } from '../../common/auth/auth.decorators.js';
import { AppError } from '../../common/errors/app-error.js';
import { RateLimit } from '../../common/rate-limit/index.js';
import { SessionService } from '../auth/index.js';

import { AccountDeletionService } from './account-deletion.service.js';
import { AccountExportService } from './account-export.service.js';
import { ProfileService } from './profile.service.js';

import type { AuthenticatedUser } from '../../common/request-context/request-context.js';
import type { FastifyRequest } from 'fastify';

const HOUR = 3600;
const DAY = 24 * HOUR;

@ApiTags('me')
@ApiBearerAuth()
@ApiResponse({ status: 401, standardSchema: ErrorResponseSchema })
@Controller('me')
export class MeController {
  constructor(
    private readonly profile: ProfileService,
    private readonly sessions: SessionService,
    private readonly deletion: AccountDeletionService,
    private readonly exporter: AccountExportService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @Header('cache-control', 'no-store')
  @ApiOperation({ summary: 'The signed-in user: profile, masked identities, badges, consent' })
  @ApiResponse({ status: 200, standardSchema: MeSchema })
  get(@CurrentUser() user: AuthenticatedUser): Promise<Me> {
    return this.profile.get(user);
  }

  @Patch()
  @RateLimit({ key: 'user', bucket: 'profile-update', limit: 30, windowSec: HOUR })
  @ApiOperation({ summary: 'Change display name, language, default city or avatar' })
  @ApiResponse({ status: 200, standardSchema: MeSchema })
  @ApiResponse({
    status: 400,
    standardSchema: ErrorResponseSchema,
    description: 'VALIDATION_FAILED, DISPLAY_NAME_NOT_ALLOWED',
  })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: UpdateMeBodySchema }) body: UpdateMeBody,
  ): Promise<Me> {
    return this.profile.update(user, body);
  }

  @Delete()
  @HttpCode(204)
  @ApiOperation({
    summary: 'Delete the account',
    description:
      'Immediate and final. Removes identities and personal data, ends every session, removes the listings and queues photos for deletion.',
  })
  @ApiResponse({ status: 204, description: 'Deleted' })
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: FastifyRequest,
  ): Promise<void> {
    await this.deletion.delete(user, request.ip);
  }

  @Get('export')
  @Header('cache-control', 'no-store')
  @Header('content-disposition', 'attachment; filename="celis-export.json"')
  @RateLimit({ key: 'user', bucket: 'account-export', limit: 5, windowSec: DAY })
  @ApiOperation({ summary: 'Download your own data as JSON (5 per day)' })
  @ApiResponse({ status: 200, standardSchema: AccountExportSchema })
  export(
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: FastifyRequest,
  ): Promise<AccountExport> {
    return this.exporter.export(user.id, request.ip);
  }

  @Get('sessions')
  @Header('cache-control', 'no-store')
  @ApiOperation({ summary: 'Devices signed in to this account' })
  @ApiResponse({ status: 200, standardSchema: SessionListSchema })
  async listSessions(@CurrentUser() user: AuthenticatedUser): Promise<SessionList> {
    return { sessions: await this.sessions.listForUser(user.id, user.sessionFamilyId) };
  }

  @Delete('sessions/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Sign out one device (the current one too)' })
  @ApiResponse({ status: 204, description: 'Signed out' })
  @ApiResponse({ status: 404, standardSchema: ErrorResponseSchema })
  async revokeSession(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: z.uuid() }) id: string,
    @Req() request: FastifyRequest,
  ): Promise<void> {
    if (!(await this.sessions.revokeOwned(user.id, id))) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Session not found');
    }
    await this.audit.record({
      action: AUDIT_ACTIONS.sessionRevoked,
      actorId: user.id,
      entity: 'session_family',
      entityId: id,
      ip: request.ip,
    });
  }
}
