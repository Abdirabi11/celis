import { Body, Controller, HttpCode, Ip, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';

import {
  ErrorResponseSchema,
  TwoFactorCodeBodySchema,
  TwoFactorSessionSchema,
  TwoFactorSetupSchema,
} from '@celis/contracts';
import type { TwoFactorCodeBody, TwoFactorSession, TwoFactorSetup } from '@celis/contracts';

import { CurrentUser, Roles } from '../../../common/auth/auth.decorators.js';
import { StaffOnly } from '../../../common/auth/staff.js';
import { RateLimit } from '../../../common/rate-limit/index.js';

import { TwoFactorService } from './two-factor.service.js';

import type { RateLimitRule } from '../../../common/rate-limit/index.js';
import type { AuthenticatedUser } from '../../../common/request-context/request-context.js';

/** Six digits, three of them valid at a time: guessing must be slow. Shared by verify and disable. */
const CODE_LIMIT: RateLimitRule = {
  key: 'user',
  bucket: 'two-factor',
  windowSec: 15 * 60,
  limit: 10,
  failClosed: true,
};

/** The only admin routes that work before the second factor was entered: setup and verify. */
@ApiTags('admin')
@ApiBearerAuth()
@Controller('admin/2fa')
export class TwoFactorController {
  constructor(private readonly twoFactor: TwoFactorService) {}

  @Roles('moderator')
  @Post('setup')
  @HttpCode(200)
  @ApiOperation({ summary: 'Get a secret for an authenticator app. Then confirm it with verify' })
  @ApiResponse({ status: 200, standardSchema: TwoFactorSetupSchema })
  @ApiResponse({
    status: 409,
    standardSchema: ErrorResponseSchema,
    description: 'CONFLICT: already set up',
  })
  setup(@CurrentUser() user: AuthenticatedUser, @Ip() ip: string): Promise<TwoFactorSetup> {
    return this.twoFactor.setup(user, ip);
  }

  @Roles('moderator')
  @Post('verify')
  @HttpCode(200)
  @RateLimit(CODE_LIMIT)
  @ApiOperation({
    summary: 'Enter a code: opens the admin API for this login for 12 hours',
    description: 'The first correct code also finishes the setup. Each code works once.',
  })
  @ApiResponse({ status: 200, standardSchema: TwoFactorSessionSchema })
  @ApiResponse({
    status: 400,
    standardSchema: ErrorResponseSchema,
    description: 'TWO_FACTOR_INVALID',
  })
  @ApiResponse({ status: 429, standardSchema: ErrorResponseSchema })
  verify(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: TwoFactorCodeBodySchema }) { code }: TwoFactorCodeBody,
    @Ip() ip: string,
  ): Promise<TwoFactorSession> {
    return this.twoFactor.verify(user, code, ip);
  }

  @StaffOnly()
  @Post('disable')
  @HttpCode(204)
  @RateLimit(CODE_LIMIT)
  @ApiOperation({ summary: 'Remove the authenticator app. Signs you out on every device' })
  @ApiResponse({ status: 204, description: 'Disabled' })
  @ApiResponse({
    status: 400,
    standardSchema: ErrorResponseSchema,
    description: 'TWO_FACTOR_INVALID',
  })
  disable(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: TwoFactorCodeBodySchema }) { code }: TwoFactorCodeBody,
    @Ip() ip: string,
  ): Promise<void> {
    return this.twoFactor.disable(user, code, ip);
  }
}
