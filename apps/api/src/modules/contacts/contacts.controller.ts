import { Body, Controller, HttpCode, Param, Post, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import { ContactSchema, ErrorResponseSchema, RevealContactBodySchema } from '@celis/contracts';
import type { Contact, RevealContactBody } from '@celis/contracts';

import { CurrentUser } from '../../common/auth/auth.decorators.js';
import { DeviceId } from '../../common/request-context/request-context.js';

import { ContactsService } from './contacts.service.js';

import type { AuthenticatedUser } from '../../common/request-context/request-context.js';
import type { FastifyReply } from 'fastify';

@ApiTags('listings')
@ApiBearerAuth()
@Controller('listings/:id/contact')
export class ContactsController {
  constructor(private readonly contacts: ContactsService) {}

  @Post()
  @HttpCode(200)
  @ApiOperation({
    summary: "Get the seller's phone number",
    description:
      'For signed-in users with a verified phone number, a limited number of times a day. Show `safetyTips` before the call or chat starts.',
  })
  @ApiResponse({ status: 200, standardSchema: ContactSchema })
  @ApiResponse({ status: 401, standardSchema: ErrorResponseSchema })
  @ApiResponse({
    status: 403,
    standardSchema: ErrorResponseSchema,
    description: 'PHONE_REQUIRED, SELF_ACTION_NOT_ALLOWED, USER_BLOCKED',
  })
  @ApiResponse({ status: 404, standardSchema: ErrorResponseSchema })
  @ApiResponse({
    status: 409,
    standardSchema: ErrorResponseSchema,
    description: 'LISTING_STATE_INVALID, CONTACT_UNAVAILABLE',
  })
  @ApiResponse({ status: 429, standardSchema: ErrorResponseSchema })
  async reveal(
    @CurrentUser() user: AuthenticatedUser,
    @DeviceId() deviceId: string | undefined,
    @Param('id', { schema: z.uuid() }) id: string,
    @Body({ schema: RevealContactBodySchema }) body: RevealContactBody,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<Contact> {
    const { contact, headers } = await this.contacts.reveal(user, id, body, deviceId);
    void reply.headers({ ...headers, 'cache-control': 'no-store' });
    return contact;
  }
}
