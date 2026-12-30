import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';

import {
  AuthTokensSchema,
  AuthUserSchema,
  DEVICE_ID_HEADER,
  EmailVerifyBodySchema,
  ErrorResponseSchema,
  MagicLinkRequestBodySchema,
  OtpRequestAcceptedSchema,
  OtpRequestBodySchema,
  OtpVerifyBodySchema,
  OtpVerifyResponseSchema,
  RefreshBodySchema,
} from '@celis/contracts';
import type {
  EmailVerifyBody,
  MagicLinkRequestBody,
  OtpRequestAccepted,
  OtpRequestBody,
  OtpVerifyBody,
  OtpVerifyResponse,
  RefreshBody,
} from '@celis/contracts';

import { CurrentUser, Public } from '../../common/auth/auth.decorators.js';
import { RateLimit, REFRESH_LIMITS } from '../../common/rate-limit/index.js';
import { RequireDeviceId } from '../../common/request-context/request-context.js';

import { AuthService } from './auth.service.js';
import { MagicLinkService } from './magic-link/magic-link.service.js';
import { OtpService } from './otp/otp.service.js';
import { requestContext } from './verification/request-context.js';
import {
  EMAIL_REQUEST_RULES,
  EMAIL_VERIFY_RULES,
  OTP_REQUEST_RULES,
  OTP_VERIFY_RULES,
} from './verification/request-limits.js';

import type { AuthenticatedUser } from '../../common/request-context/request-context.js';
import type { RefreshResponse } from './auth.service.js';
import type { FastifyRequest } from 'fastify';

const RefreshResponseSchema = AuthTokensSchema.extend({ user: AuthUserSchema }).meta({
  id: 'RefreshResponse',
});

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly otp: OtpService,
    private readonly magicLinks: MagicLinkService,
  ) {}

  @Public()
  @RequireDeviceId()
  @Post('otp/request')
  @HttpCode(202)
  @RateLimit(...OTP_REQUEST_RULES)
  @ApiOperation({
    summary: 'Send a 6-digit login code by SMS',
    description:
      'Same 202 response whether or not the number has an account. Limits: 1/60 s, 5/hour, 10/day per number and per device, plus a per-IP ceiling.',
  })
  @ApiHeader({ name: DEVICE_ID_HEADER, required: true, description: 'Stable per-install UUID' })
  @ApiResponse({ status: 202, standardSchema: OtpRequestAcceptedSchema })
  @ApiResponse({
    status: 400,
    standardSchema: ErrorResponseSchema,
    description: 'PHONE_NOT_SUPPORTED, DEVICE_ID_REQUIRED, VALIDATION_FAILED',
  })
  @ApiResponse({ status: 429, standardSchema: ErrorResponseSchema })
  @ApiResponse({
    status: 503,
    standardSchema: ErrorResponseSchema,
    description: 'OTP_DELIVERY_FAILED',
  })
  requestOtp(
    @Body({ schema: OtpRequestBodySchema }) body: OtpRequestBody,
    @Req() request: FastifyRequest,
  ): Promise<OtpRequestAccepted> {
    return this.otp.request(
      body.phone,
      { target: { purpose: 'login' }, locale: body.locale },
      requestContext(request),
    );
  }

  @Public()
  @Post('otp/verify')
  @HttpCode(200)
  @RateLimit(...OTP_VERIFY_RULES)
  @ApiOperation({ summary: 'Exchange the code for tokens; creates the account on first login' })
  @ApiResponse({ status: 200, standardSchema: OtpVerifyResponseSchema })
  @ApiResponse({
    status: 400,
    standardSchema: ErrorResponseSchema,
    description:
      'OTP_INVALID (details.attemptsRemaining), OTP_EXPIRED, OTP_ATTEMPTS_EXCEEDED, CONSENT_REQUIRED (details: current versions; the code stays valid)',
  })
  @ApiResponse({
    status: 403,
    standardSchema: ErrorResponseSchema,
    description: 'ACCOUNT_BANNED, ACCOUNT_SUSPENDED',
  })
  verifyOtp(
    @Body({ schema: OtpVerifyBodySchema }) body: OtpVerifyBody,
    @Req() request: FastifyRequest,
  ): Promise<OtpVerifyResponse> {
    return this.auth.verifyOtp(body, requestContext(request));
  }

  @Public()
  @RequireDeviceId()
  @Post('email/magic-link')
  @HttpCode(202)
  @RateLimit(...EMAIL_REQUEST_RULES)
  @ApiOperation({
    summary: 'Email a sign-in link (single use, 15 minutes)',
    description:
      'Same 202 response whether or not the address has an account. Limits: 1/60 s, 5/hour, 10/day per address and per device, plus a per-IP ceiling. The link opens MAGIC_LINK_URL (ADMIN_MAGIC_LINK_URL for `app: admin`) with `#token=…&purpose=login`.',
  })
  @ApiHeader({ name: DEVICE_ID_HEADER, required: true, description: 'Stable per-install UUID' })
  @ApiResponse({ status: 202, standardSchema: OtpRequestAcceptedSchema })
  @ApiResponse({
    status: 400,
    standardSchema: ErrorResponseSchema,
    description: 'DEVICE_ID_REQUIRED, VALIDATION_FAILED',
  })
  @ApiResponse({ status: 429, standardSchema: ErrorResponseSchema })
  @ApiResponse({
    status: 503,
    standardSchema: ErrorResponseSchema,
    description: 'EMAIL_DELIVERY_FAILED',
  })
  requestMagicLink(
    @Body({ schema: MagicLinkRequestBodySchema }) body: MagicLinkRequestBody,
    @Req() request: FastifyRequest,
  ): Promise<OtpRequestAccepted> {
    return this.magicLinks.request(
      body.email,
      { target: { purpose: 'login' }, locale: body.locale, app: body.app },
      requestContext(request),
    );
  }

  @Public()
  @Post('email/verify')
  @HttpCode(200)
  @RateLimit(...EMAIL_VERIFY_RULES)
  @ApiOperation({
    summary: 'Exchange an email link for tokens; creates the account on first login',
  })
  @ApiResponse({ status: 200, standardSchema: OtpVerifyResponseSchema })
  @ApiResponse({
    status: 400,
    standardSchema: ErrorResponseSchema,
    description:
      'MAGIC_LINK_INVALID, CONSENT_REQUIRED (details: current versions; the link stays valid)',
  })
  @ApiResponse({
    status: 403,
    standardSchema: ErrorResponseSchema,
    description: 'ACCOUNT_BANNED, ACCOUNT_SUSPENDED',
  })
  verifyMagicLink(
    @Body({ schema: EmailVerifyBodySchema }) body: EmailVerifyBody,
    @Req() request: FastifyRequest,
  ): Promise<OtpVerifyResponse> {
    return this.auth.verifyMagicLink(body, requestContext(request));
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  @RateLimit(
    { key: 'device', bucket: 'auth-refresh', ...REFRESH_LIMITS.device },
    { key: 'ip', bucket: 'auth-refresh-ip', ...REFRESH_LIMITS.ip },
  )
  @ApiOperation({
    summary: 'Rotate the refresh token',
    description:
      'Each refresh token works once. Presenting a used token revokes every session of that login (reuse detection).',
  })
  @ApiResponse({ status: 200, standardSchema: RefreshResponseSchema })
  @ApiResponse({
    status: 401,
    standardSchema: ErrorResponseSchema,
    description: 'REFRESH_TOKEN_INVALID',
  })
  @ApiResponse({
    status: 403,
    standardSchema: ErrorResponseSchema,
    description: 'ACCOUNT_BANNED, ACCOUNT_SUSPENDED',
  })
  refresh(
    @Body({ schema: RefreshBodySchema }) body: RefreshBody,
    @Req() request: FastifyRequest,
  ): Promise<RefreshResponse> {
    return this.auth.refresh(body.refreshToken, body.deviceId, requestContext(request));
  }

  @Post('logout')
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Sign out on this device (revokes this login’s refresh tokens)' })
  @ApiResponse({ status: 204, description: 'Signed out' })
  @ApiResponse({ status: 401, standardSchema: ErrorResponseSchema })
  async logout(
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: FastifyRequest,
  ): Promise<void> {
    await this.auth.logout(user, requestContext(request));
  }

  @Post('logout-all')
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Sign out on every device' })
  @ApiResponse({ status: 204, description: 'Signed out everywhere' })
  @ApiResponse({ status: 401, standardSchema: ErrorResponseSchema })
  async logoutAll(
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: FastifyRequest,
  ): Promise<void> {
    await this.auth.logoutAll(user, requestContext(request));
  }
}
