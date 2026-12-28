import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';

import {
  ErrorResponseSchema,
  IdentityListSchema,
  LinkEmailRequestBodySchema,
  LinkEmailVerifyBodySchema,
  LinkPhoneRequestBodySchema,
  LinkPhoneVerifyBodySchema,
  OtpRequestAcceptedSchema,
} from '@celis/contracts';
import type {
  IdentityList,
  LinkEmailRequestBody,
  LinkEmailVerifyBody,
  LinkPhoneRequestBody,
  LinkPhoneVerifyBody,
  OtpRequestAccepted,
} from '@celis/contracts';

import { CurrentUser } from '../../../common/auth/auth.decorators.js';
import { RateLimit } from '../../../common/rate-limit/index.js';
import { RequireDeviceId } from '../../../common/request-context/request-context.js';
import { PrismaService } from '../../../infra/prisma/prisma.service.js';
import { MagicLinkService } from '../magic-link/magic-link.service.js';
import { OtpService } from '../otp/otp.service.js';
import { requestContext } from '../verification/request-context.js';
import {
  EMAIL_REQUEST_RULES,
  EMAIL_VERIFY_RULES,
  OTP_REQUEST_RULES,
  OTP_VERIFY_RULES,
} from '../verification/request-limits.js';

import { IdentityService } from './identity.service.js';

import type { AuthenticatedUser } from '../../../common/request-context/request-context.js';
import type { FastifyRequest } from 'fastify';

const CONFLICTS = {
  status: 409,
  standardSchema: ErrorResponseSchema,
  description: 'IDENTITY_IN_USE (another account has it), IDENTITY_ALREADY_LINKED',
};

/** Adds a phone or email to the signed-in account. Other accounts are never merged in. */
@ApiTags('me')
@ApiBearerAuth()
@Controller('me/identities')
export class IdentityController {
  constructor(
    private readonly otp: OtpService,
    private readonly magicLinks: MagicLinkService,
    private readonly identities: IdentityService,
    private readonly prisma: PrismaService,
  ) {}

  @RequireDeviceId()
  @Post('phone/request')
  @HttpCode(202)
  @RateLimit(...OTP_REQUEST_RULES)
  @ApiOperation({ summary: 'Send a code to a phone number to add it to this account' })
  @ApiResponse({ status: 202, standardSchema: OtpRequestAcceptedSchema })
  @ApiResponse({ status: 429, standardSchema: ErrorResponseSchema })
  async requestPhone(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: LinkPhoneRequestBodySchema }) body: LinkPhoneRequestBody,
    @Req() request: FastifyRequest,
  ): Promise<OtpRequestAccepted> {
    return this.otp.request(
      body.phone,
      { target: { purpose: 'link', userId: user.id }, locale: await this.localeOf(user.id) },
      requestContext(request),
    );
  }

  @Post('phone/verify')
  @HttpCode(200)
  @RateLimit(...OTP_VERIFY_RULES)
  @ApiOperation({ summary: 'Confirm the code and add the phone number' })
  @ApiResponse({ status: 200, standardSchema: IdentityListSchema })
  @ApiResponse(CONFLICTS)
  async verifyPhone(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: LinkPhoneVerifyBodySchema }) body: LinkPhoneVerifyBody,
    @Req() request: FastifyRequest,
  ): Promise<IdentityList> {
    const now = new Date();
    await this.otp.verify(
      body.phone,
      body.code,
      { purpose: 'link', userId: user.id },
      now,
      (tx, verified) => this.identities.attach(tx, user.id, verified, requestContext(request), now),
    );
    return { identities: await this.identities.list(user.id) };
  }

  @RequireDeviceId()
  @Post('email/request')
  @HttpCode(202)
  @RateLimit(...EMAIL_REQUEST_RULES)
  @ApiOperation({
    summary: 'Email a link that adds the address to this account',
    description: 'The link opens MAGIC_LINK_URL with `#token=…&purpose=link`.',
  })
  @ApiResponse({ status: 202, standardSchema: OtpRequestAcceptedSchema })
  @ApiResponse({ status: 429, standardSchema: ErrorResponseSchema })
  async requestEmail(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: LinkEmailRequestBodySchema }) body: LinkEmailRequestBody,
    @Req() request: FastifyRequest,
  ): Promise<OtpRequestAccepted> {
    return this.magicLinks.request(
      body.email,
      { target: { purpose: 'link', userId: user.id }, locale: await this.localeOf(user.id) },
      requestContext(request),
    );
  }

  @Post('email/verify')
  @HttpCode(200)
  @RateLimit(...EMAIL_VERIFY_RULES)
  @ApiOperation({
    summary: 'Confirm the emailed link and add the address',
    description: 'Must be called by the account that asked for the link.',
  })
  @ApiResponse({ status: 200, standardSchema: IdentityListSchema })
  @ApiResponse({
    status: 400,
    standardSchema: ErrorResponseSchema,
    description: 'MAGIC_LINK_INVALID',
  })
  @ApiResponse(CONFLICTS)
  async verifyEmail(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: LinkEmailVerifyBodySchema }) body: LinkEmailVerifyBody,
    @Req() request: FastifyRequest,
  ): Promise<IdentityList> {
    const now = new Date();
    await this.magicLinks.verify(
      body.token,
      { purpose: 'link', userId: user.id },
      now,
      (tx, verified) => this.identities.attach(tx, user.id, verified, requestContext(request), now),
    );
    return { identities: await this.identities.list(user.id) };
  }

  private async localeOf(userId: string) {
    const { locale } = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { locale: true },
    });
    return locale;
  }
}
