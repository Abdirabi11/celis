import { Controller, Get, Query, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';

import { CategoriesResponseSchema, ReferenceQuerySchema } from '@celis/contracts';
import type { ReferenceQuery } from '@celis/contracts';

import { Public } from '../../common/auth/auth.decorators.js';
import { sendCachedBody } from '../../infra/reference-cache/http-cache.js';

import { CategoriesService } from './categories.service.js';

import type { FastifyReply, FastifyRequest } from 'fastify';

@ApiTags('reference')
@Public()
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  @ApiOperation({
    summary: 'The category tree, with the attributes of each category',
    description:
      'Listings go into leaf categories. Cacheable: send the ETag back in If-None-Match to get 304. A missing or unsupported locale means Somali.',
  })
  @ApiQuery({ name: 'locale', required: false, enum: ['so', 'en', 'ar'] })
  @ApiResponse({ status: 200, standardSchema: CategoriesResponseSchema })
  @ApiResponse({ status: 304, description: 'Not modified' })
  async list(
    @Query({ schema: ReferenceQuerySchema }) query: ReferenceQuery,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    sendCachedBody(request, reply, await this.categories.getTree(query.locale));
  }
}
