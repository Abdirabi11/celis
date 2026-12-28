import { Controller, Get, Query, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';

import { LocationsResponseSchema, ReferenceQuerySchema } from '@celis/contracts';
import type { ReferenceQuery } from '@celis/contracts';

import { Public } from '../../common/auth/auth.decorators.js';
import { sendCachedBody } from '../../infra/reference-cache/http-cache.js';

import { LocationsService } from './locations.service.js';

import type { FastifyReply, FastifyRequest } from 'fastify';

@ApiTags('reference')
@Public()
@Controller('locations')
export class LocationsController {
  constructor(private readonly locations: LocationsService) {}

  @Get()
  @ApiOperation({
    summary: 'Regions, their cities and districts',
    description:
      'Launch cities come first. Cacheable: send the ETag back in If-None-Match to get 304. A missing or unsupported locale means Somali.',
  })
  @ApiQuery({ name: 'locale', required: false, enum: ['so', 'en', 'ar'] })
  @ApiResponse({ status: 200, standardSchema: LocationsResponseSchema })
  @ApiResponse({ status: 304, description: 'Not modified' })
  async list(
    @Query({ schema: ReferenceQuerySchema }) query: ReferenceQuery,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    sendCachedBody(request, reply, await this.locations.getTree(query.locale));
  }
}
