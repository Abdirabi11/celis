import { Controller, Delete, HttpCode, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import { ErrorResponseSchema } from '@celis/contracts';

import { CurrentUser } from '../../common/auth/auth.decorators.js';
import { RATE_LIMIT_POLICIES, RateLimit } from '../../common/rate-limit/index.js';

import { BlocksService } from './blocks.service.js';

import type { AuthenticatedUser } from '../../common/request-context/request-context.js';

const UserIdSchema = z.uuid();

@ApiTags('safety')
@ApiBearerAuth()
@Controller('blocks')
export class BlocksController {
  constructor(private readonly blocks: BlocksService) {}

  @Post(':userId')
  @HttpCode(204)
  @RateLimit({ ...RATE_LIMIT_POLICIES.block, key: 'user' })
  @ApiOperation({
    summary: 'Block a user',
    description:
      'They no longer see your listings and cannot get your number. They are not told. Safe to repeat.',
  })
  @ApiResponse({ status: 204, description: 'Blocked' })
  @ApiResponse({
    status: 403,
    standardSchema: ErrorResponseSchema,
    description: 'SELF_ACTION_NOT_ALLOWED',
  })
  @ApiResponse({ status: 404, standardSchema: ErrorResponseSchema })
  @ApiResponse({ status: 429, standardSchema: ErrorResponseSchema })
  async block(
    @CurrentUser() user: AuthenticatedUser,
    @Param('userId', { schema: UserIdSchema }) userId: string,
  ): Promise<void> {
    await this.blocks.block(user.id, userId);
  }

  @Delete(':userId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Unblock a user', description: 'Safe to repeat.' })
  @ApiResponse({ status: 204, description: 'Not blocked any more' })
  async unblock(
    @CurrentUser() user: AuthenticatedUser,
    @Param('userId', { schema: UserIdSchema }) userId: string,
  ): Promise<void> {
    await this.blocks.unblock(user.id, userId);
  }
}
