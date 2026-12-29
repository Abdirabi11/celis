import { Controller, Delete, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import { ErrorResponseSchema, FavoritesPageSchema, FavoritesQuerySchema } from '@celis/contracts';
import type { FavoritesPage, FavoritesQuery } from '@celis/contracts';

import { CurrentUser } from '../../common/auth/auth.decorators.js';

import { FavoritesService } from './favorites.service.js';

import type { AuthenticatedUser } from '../../common/request-context/request-context.js';

const ListingIdSchema = z.uuid();

@ApiTags('favorites')
@ApiBearerAuth()
@Controller()
export class FavoritesController {
  constructor(private readonly favorites: FavoritesService) {}

  @Post('favorites/:listingId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Add a listing to your favorites', description: 'Safe to repeat.' })
  @ApiResponse({ status: 204, description: 'Added' })
  @ApiResponse({ status: 404, standardSchema: ErrorResponseSchema })
  @ApiResponse({
    status: 409,
    standardSchema: ErrorResponseSchema,
    description: 'LISTING_STATE_INVALID',
  })
  async add(
    @CurrentUser() user: AuthenticatedUser,
    @Param('listingId', { schema: ListingIdSchema }) listingId: string,
  ): Promise<void> {
    await this.favorites.add(user.id, listingId);
  }

  @Delete('favorites/:listingId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove a listing from your favorites', description: 'Safe to repeat.' })
  @ApiResponse({ status: 204, description: 'Removed' })
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('listingId', { schema: ListingIdSchema }) listingId: string,
  ): Promise<void> {
    await this.favorites.remove(user.id, listingId);
  }

  @Get('me/favorites')
  @ApiOperation({
    summary: 'Your favorites, last added first',
    description: 'Active listings, and sold ones for 7 days. Others are left out.',
  })
  @ApiResponse({ status: 200, standardSchema: FavoritesPageSchema })
  @ApiResponse({ status: 400, standardSchema: ErrorResponseSchema })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: FavoritesQuerySchema }) query: FavoritesQuery,
  ): Promise<FavoritesPage> {
    return this.favorites.list(user.id, query);
  }
}
