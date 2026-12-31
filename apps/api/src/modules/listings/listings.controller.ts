import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Ip,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import {
  CreateListingBodySchema,
  ErrorResponseSchema,
  ListingDetailSchema,
  ListingPageSchema,
  ListingSchema,
  MyListingsQuerySchema,
  UpdateListingBodySchema,
} from '@celis/contracts';
import type {
  CreateListingBody,
  Listing,
  ListingDetail,
  ListingPage,
  MyListingsQuery,
  UpdateListingBody,
} from '@celis/contracts';

import { CurrentUser, Public } from '../../common/auth/auth.decorators.js';
import { IdempotencyKey } from '../../common/idempotency/idempotency.js';
import { Idempotent } from '../../common/idempotency/idempotent.decorator.js';
import { RATE_LIMIT_POLICIES, RateLimit } from '../../common/rate-limit/index.js';
import { DeviceId } from '../../common/request-context/request-context.js';

import { ListingQueriesService } from './listing-queries.service.js';
import { ListingViewsService } from './listing-views.service.js';
import { ListingsService } from './listings.service.js';

import type { AuthenticatedUser } from '../../common/request-context/request-context.js';

const ListingIdSchema = z.uuid();

/** Create, publish and manage listings (blueprint §3.2, §4.2). */
@ApiTags('listings')
@ApiBearerAuth()
@Controller('listings')
export class ListingsController {
  constructor(
    private readonly listings: ListingsService,
    private readonly queries: ListingQueriesService,
    private readonly views: ListingViewsService,
  ) {}

  @Post()
  @Idempotent('listing.create', { required: true })
  @RateLimit({ ...RATE_LIMIT_POLICIES.createListing, key: 'user' })
  @ApiOperation({
    summary: 'Create a draft',
    description:
      'Repeating the request with the same Idempotency-Key returns the same draft. Phone numbers, links and emails are removed from the description; `owner.contactInfoRemoved` tells.',
  })
  @ApiResponse({ status: 201, standardSchema: ListingSchema })
  @ApiResponse({
    status: 400,
    standardSchema: ErrorResponseSchema,
    description: 'VALIDATION_FAILED, IDEMPOTENCY_KEY_REQUIRED',
  })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @IdempotencyKey() idempotencyKey: string,
    @Body({ schema: CreateListingBodySchema }) body: CreateListingBody,
  ): Promise<Listing> {
    return this.listings.create(user, body, idempotencyKey);
  }

  @Get(':id')
  @Public()
  @ApiOperation({
    summary: 'One listing',
    description:
      'Public for active listings and for 7 days after a sale. The seller and staff also see the others. For listings that are gone for good, `error.details.gone` has the category and city.',
  })
  @ApiResponse({ status: 200, standardSchema: ListingDetailSchema })
  @ApiResponse({ status: 404, standardSchema: ErrorResponseSchema })
  get(
    @CurrentUser({ optional: true }) user: AuthenticatedUser | undefined,
    @Param('id', { schema: ListingIdSchema }) id: string,
  ): Promise<ListingDetail> {
    return this.queries.detail(id, user);
  }

  @Post(':id/view')
  @Public()
  @HttpCode(204)
  @ApiOperation({
    summary: 'Count a view',
    description:
      'Send it when somebody looks at the listing. Counts each person once a day, and not the seller.',
  })
  @ApiResponse({ status: 204, description: 'Noted, also for listings that do not exist' })
  async view(
    @CurrentUser({ optional: true }) user: AuthenticatedUser | undefined,
    @DeviceId() deviceId: string | undefined,
    @Ip() ip: string,
    @Param('id', { schema: ListingIdSchema }) id: string,
  ): Promise<void> {
    await this.views.record(id, user?.id ?? deviceId ?? ip, user?.id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Change a draft or an active listing',
    description:
      'New texts, photos or a new category are checked again, so an active listing can change to `pending_review` or `rejected`: look at `status` in the response.',
  })
  @ApiResponse({ status: 200, standardSchema: ListingSchema })
  @ApiResponse({ status: 400, standardSchema: ErrorResponseSchema })
  @ApiResponse({ status: 404, standardSchema: ErrorResponseSchema })
  @ApiResponse({
    status: 409,
    standardSchema: ErrorResponseSchema,
    description: 'LISTING_STATE_INVALID, DUPLICATE_LISTING',
  })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: ListingIdSchema }) id: string,
    @Body({ schema: UpdateListingBodySchema }) body: UpdateListingBody,
  ): Promise<Listing> {
    return this.listings.update(user, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove a listing' })
  @ApiResponse({ status: 204, description: 'Removed' })
  @ApiResponse({ status: 404, standardSchema: ErrorResponseSchema })
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: ListingIdSchema }) id: string,
  ): Promise<void> {
    await this.listings.remove(user, id);
  }

  @Post(':id/publish')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Publish a draft',
    description:
      'The result is in `status`: `active`, `pending_review` or `rejected` (with `owner.rejectionReason`). Safe to repeat.',
  })
  @ApiResponse({ status: 200, standardSchema: ListingSchema })
  @ApiResponse({ status: 400, standardSchema: ErrorResponseSchema })
  @ApiResponse({
    status: 403,
    standardSchema: ErrorResponseSchema,
    description: 'PHONE_REQUIRED, POSTING_RESTRICTED',
  })
  @ApiResponse({ status: 404, standardSchema: ErrorResponseSchema })
  @ApiResponse({
    status: 409,
    standardSchema: ErrorResponseSchema,
    description: 'DUPLICATE_LISTING, LISTING_LIMIT_REACHED, LISTING_STATE_INVALID',
  })
  @ApiResponse({ status: 429, standardSchema: ErrorResponseSchema })
  publish(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: ListingIdSchema }) id: string,
  ): Promise<Listing> {
    return this.listings.publish(user, id);
  }

  @Post(':id/mark-sold')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Mark as sold',
    description: 'Shown as sold for 7 more days. Safe to repeat.',
  })
  @ApiResponse({ status: 200, standardSchema: ListingSchema })
  @ApiResponse({ status: 404, standardSchema: ErrorResponseSchema })
  @ApiResponse({
    status: 409,
    standardSchema: ErrorResponseSchema,
    description: 'LISTING_STATE_INVALID',
  })
  markSold(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: ListingIdSchema }) id: string,
  ): Promise<Listing> {
    return this.listings.markSold(user, id);
  }

  @Post(':id/renew')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Renew for another period',
    description: 'Free, up to 3 times, from 3 days before expiry until 60 days after it.',
  })
  @ApiResponse({ status: 200, standardSchema: ListingSchema })
  @ApiResponse({
    status: 403,
    standardSchema: ErrorResponseSchema,
    description: 'PHONE_REQUIRED, POSTING_RESTRICTED',
  })
  @ApiResponse({ status: 404, standardSchema: ErrorResponseSchema })
  @ApiResponse({
    status: 409,
    standardSchema: ErrorResponseSchema,
    description:
      'RENEWAL_LIMIT_REACHED, LISTING_LIMIT_REACHED, DUPLICATE_LISTING, LISTING_STATE_INVALID',
  })
  renew(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: ListingIdSchema }) id: string,
  ): Promise<Listing> {
    return this.listings.renew(user, id);
  }

  @Post(':id/bump')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Move up in the results',
    description: 'Free once per 7 days.',
  })
  @ApiResponse({ status: 200, standardSchema: ListingSchema })
  @ApiResponse({
    status: 403,
    standardSchema: ErrorResponseSchema,
    description: 'PHONE_REQUIRED, POSTING_RESTRICTED',
  })
  @ApiResponse({ status: 404, standardSchema: ErrorResponseSchema })
  @ApiResponse({
    status: 409,
    standardSchema: ErrorResponseSchema,
    description: 'BUMP_TOO_SOON, LISTING_STATE_INVALID',
  })
  bump(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: ListingIdSchema }) id: string,
  ): Promise<Listing> {
    return this.listings.bump(user, id);
  }
}

@ApiTags('listings')
@ApiBearerAuth()
@Controller('me/listings')
export class MyListingsController {
  constructor(private readonly queries: ListingQueriesService) {}

  @Get()
  @ApiOperation({ summary: 'Your listings, newest first' })
  @ApiResponse({ status: 200, standardSchema: ListingPageSchema })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: MyListingsQuerySchema }) query: MyListingsQuery,
  ): Promise<ListingPage> {
    return this.queries.listMine(user.id, query);
  }
}
