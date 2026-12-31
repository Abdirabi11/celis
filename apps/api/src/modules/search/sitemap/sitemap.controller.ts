import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';

import {
  ErrorResponseSchema,
  SITEMAP_PAGE_SIZE,
  SitemapListingsQuerySchema,
  SitemapListingsResponseSchema,
  SitemapResponseSchema,
} from '@celis/contracts';
import type {
  SitemapListingsQuery,
  SitemapListingsResponse,
  SitemapResponse,
} from '@celis/contracts';

import { Public } from '../../../common/auth/auth.decorators.js';

import { SitemapService } from './sitemap.service.js';

/** For the website's sitemap.xml. */
@ApiTags('listings')
@Public()
@Controller('sitemap')
export class SitemapController {
  constructor(private readonly sitemap: SitemapService) {}

  @Get()
  @ApiOperation({
    summary: 'Cities and categories with listings, and the number of listing pages',
    description: 'For the sitemap of the website.',
  })
  @ApiResponse({ status: 200, standardSchema: SitemapResponseSchema })
  overview(): Promise<SitemapResponse> {
    return this.sitemap.overview();
  }

  @Get('listings')
  @ApiOperation({
    summary: 'IDs of all listings online',
    description: `For the sitemap of the website: ${String(SITEMAP_PAGE_SIZE)} per page, oldest first.`,
  })
  @ApiQuery({ name: 'page', required: false, description: 'From 0', type: 'integer' })
  @ApiResponse({ status: 200, standardSchema: SitemapListingsResponseSchema })
  @ApiResponse({ status: 400, standardSchema: ErrorResponseSchema })
  listings(
    @Query({ schema: SitemapListingsQuerySchema }) { page }: SitemapListingsQuery,
  ): Promise<SitemapListingsResponse> {
    return this.sitemap.listings(page);
  }
}
