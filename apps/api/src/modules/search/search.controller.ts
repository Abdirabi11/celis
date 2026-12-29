import { Controller, Get, Query, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';

import {
  ErrorResponseSchema,
  LISTING_CONDITIONS,
  SEARCH_SORTS,
  SearchListingsQuerySchema,
  SearchListingsResponseSchema,
} from '@celis/contracts';
import type { SearchListingsQuery } from '@celis/contracts';

import { CurrentUser, Public } from '../../common/auth/auth.decorators.js';
import { sendFreshJson } from '../../infra/reference-cache/http-cache.js';

import { SearchService } from './search.service.js';

import type { AuthenticatedUser } from '../../common/request-context/request-context.js';
import type { FastifyReply, FastifyRequest } from 'fastify';

@ApiTags('listings')
@Public()
@Controller('listings')
export class SearchController {
  constructor(private readonly search: SearchService) {}

  @Get()
  @ApiOperation({
    summary: 'Search and browse listings',
    description:
      'Without parameters: the newest listings. For the next page, repeat the same parameters and add `nextCursor` as `cursor`. Signed-in users do not get listings of sellers who blocked them. Send the ETag back in If-None-Match to get 304.',
  })
  @ApiQuery({ name: 'q', required: false, description: 'Words to look for' })
  @ApiQuery({
    name: 'category',
    required: false,
    description: 'ID or slug; includes the categories below it',
  })
  @ApiQuery({ name: 'city', required: false, description: 'ID or slug' })
  @ApiQuery({ name: 'district', required: false, description: 'ID, or slug together with `city`' })
  @ApiQuery({ name: 'price_min', required: false, description: 'US cents', type: 'integer' })
  @ApiQuery({ name: 'price_max', required: false, description: 'US cents', type: 'integer' })
  @ApiQuery({
    name: 'condition',
    required: false,
    description: `One or more of ${LISTING_CONDITIONS.join(', ')}, separated by commas`,
  })
  @ApiQuery({
    name: 'attrs[key]',
    required: false,
    description: 'Filterable attribute of the category, e.g. `attrs[brand]=samsung,tecno`',
  })
  @ApiQuery({
    name: 'sort',
    required: false,
    enum: SEARCH_SORTS,
    description: 'Default: relevance with `q`, otherwise newest',
  })
  @ApiQuery({ name: 'cursor', required: false, description: '`nextCursor` of the previous page' })
  @ApiQuery({ name: 'limit', required: false, description: '1 to 50, default 20', type: 'integer' })
  @ApiQuery({ name: 'fields', required: false, enum: ['card'] })
  @ApiQuery({ name: 'facets', required: false, enum: ['0', '1'], description: 'Add result counts' })
  @ApiQuery({ name: 'locale', required: false, enum: ['so', 'en', 'ar'] })
  @ApiResponse({ status: 200, standardSchema: SearchListingsResponseSchema })
  @ApiResponse({ status: 304, description: 'Not modified' })
  @ApiResponse({ status: 400, standardSchema: ErrorResponseSchema })
  @ApiResponse({ status: 503, standardSchema: ErrorResponseSchema })
  async list(
    @CurrentUser({ optional: true }) user: AuthenticatedUser | undefined,
    @Query({ schema: SearchListingsQuerySchema }) query: SearchListingsQuery,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    const results = await this.search.search(query, user?.id);
    await sendFreshJson(request, reply, results, { personal: user !== undefined });
  }
}
