import { Body, Controller, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';

import { AppealSchema, CreateAppealBodySchema, ErrorResponseSchema } from '@celis/contracts';
import type { Appeal, CreateAppealBody } from '@celis/contracts';

import { CurrentUser } from '../../../common/auth/auth.decorators.js';
import { Idempotent } from '../../../common/idempotency/idempotent.decorator.js';

import { AppealsService } from './appeals.service.js';

import type { AuthenticatedUser } from '../../../common/request-context/request-context.js';

/** For every user, not only staff. */
@ApiTags('safety')
@ApiBearerAuth()
@Controller('appeals')
export class AppealsController {
  constructor(private readonly appeals: AppealsService) {}

  @Post()
  @Idempotent('appeal.create')
  @ApiOperation({
    summary: 'Ask for a second look at a refused or removed listing, or a limit on your account',
    description: 'Another moderator reviews it. Each decision can be appealed once.',
  })
  @ApiResponse({ status: 201, standardSchema: AppealSchema })
  @ApiResponse({ status: 400, standardSchema: ErrorResponseSchema })
  @ApiResponse({ status: 404, standardSchema: ErrorResponseSchema })
  @ApiResponse({
    status: 409,
    standardSchema: ErrorResponseSchema,
    description: 'APPEAL_NOT_POSSIBLE',
  })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: CreateAppealBodySchema }) body: CreateAppealBody,
  ): Promise<Appeal> {
    return this.appeals.create(user.id, body);
  }
}
