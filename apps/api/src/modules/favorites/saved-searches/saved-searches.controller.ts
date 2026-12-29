import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import {
  CreateSavedSearchBodySchema,
  ErrorResponseSchema,
  SavedSearchListSchema,
  SavedSearchSchema,
} from '@celis/contracts';
import type { CreateSavedSearchBody, SavedSearch, SavedSearchList } from '@celis/contracts';

import { CurrentUser } from '../../../common/auth/auth.decorators.js';
import { Idempotent } from '../../../common/idempotency/idempotent.decorator.js';

import { SavedSearchesService } from './saved-searches.service.js';

import type { AuthenticatedUser } from '../../../common/request-context/request-context.js';

@ApiTags('favorites')
@ApiBearerAuth()
@Controller('saved-searches')
export class SavedSearchesController {
  constructor(private readonly savedSearches: SavedSearchesService) {}

  @Post()
  @Idempotent('saved-search.create')
  @ApiOperation({
    summary: 'Save a search',
    description:
      'Takes the filters of `GET /v1/listings`. Saving the same search again only updates `notify`. Alerts start in Phase 2.',
  })
  @ApiResponse({ status: 201, standardSchema: SavedSearchSchema })
  @ApiResponse({ status: 400, standardSchema: ErrorResponseSchema })
  @ApiResponse({
    status: 409,
    standardSchema: ErrorResponseSchema,
    description: 'SAVED_SEARCH_LIMIT_REACHED',
  })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: CreateSavedSearchBodySchema }) body: CreateSavedSearchBody,
  ): Promise<SavedSearch> {
    return this.savedSearches.create(user.id, body);
  }

  @Get()
  @ApiOperation({ summary: 'Your saved searches, newest first' })
  @ApiResponse({ status: 200, standardSchema: SavedSearchListSchema })
  list(@CurrentUser() user: AuthenticatedUser): Promise<SavedSearchList> {
    return this.savedSearches.list(user.id);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a saved search' })
  @ApiResponse({ status: 204, description: 'Deleted' })
  @ApiResponse({ status: 404, standardSchema: ErrorResponseSchema })
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: z.uuid() }) id: string,
  ): Promise<void> {
    await this.savedSearches.remove(user.id, id);
  }
}
