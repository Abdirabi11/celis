import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import {
  ErrorResponseSchema,
  PublicProfileSchema,
  SellerListingsQuerySchema,
  SellerListingsSchema,
} from '@celis/contracts';
import type { PublicProfile, SellerListings, SellerListingsQuery } from '@celis/contracts';

import { CurrentUser, Public } from '../../common/auth/auth.decorators.js';

import { ListingQueriesService } from './listing-queries.service.js';

import type { AuthenticatedUser } from '../../common/request-context/request-context.js';

const UserIdSchema = z.uuid();

/** The public page of somebody who sells (blueprint §4.5). */
@ApiTags('listings')
@ApiBearerAuth()
@Public()
@Controller('users/:id')
export class SellersController {
  constructor(private readonly queries: ListingQueriesService) {}

  @Get()
  @ApiOperation({ summary: 'Public profile of a seller' })
  @ApiResponse({ status: 200, standardSchema: PublicProfileSchema })
  @ApiResponse({ status: 404, standardSchema: ErrorResponseSchema })
  get(
    @CurrentUser({ optional: true }) user: AuthenticatedUser | undefined,
    @Param('id', { schema: UserIdSchema }) id: string,
  ): Promise<PublicProfile> {
    return this.queries.publicProfile(id, user?.id);
  }

  @Get('listings')
  @ApiOperation({ summary: 'What a seller has online, newest first' })
  @ApiQuery({ name: 'cursor', required: false, description: '`nextCursor` of the previous page' })
  @ApiQuery({ name: 'limit', required: false, description: '1 to 50, default 20', type: 'integer' })
  @ApiQuery({ name: 'locale', required: false, enum: ['so', 'en', 'ar'] })
  @ApiResponse({ status: 200, standardSchema: SellerListingsSchema })
  @ApiResponse({ status: 400, standardSchema: ErrorResponseSchema })
  @ApiResponse({ status: 404, standardSchema: ErrorResponseSchema })
  listings(
    @CurrentUser({ optional: true }) user: AuthenticatedUser | undefined,
    @Param('id', { schema: UserIdSchema }) id: string,
    @Query({ schema: SellerListingsQuerySchema }) query: SellerListingsQuery,
  ): Promise<SellerListings> {
    return this.queries.listOfSeller(id, query, user?.id);
  }
}
