import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import {
  ErrorResponseSchema,
  MediaSchema,
  UPLOAD_URL_TTL_SEC,
  UploadUrlBodySchema,
  UploadUrlResponseSchema,
} from '@celis/contracts';
import type { Media, UploadUrlBody, UploadUrlResponse } from '@celis/contracts';

import { CurrentUser } from '../../common/auth/auth.decorators.js';
import { Idempotent } from '../../common/idempotency/idempotent.decorator.js';

import { MediaService } from './media.service.js';

import type { AuthenticatedUser } from '../../common/request-context/request-context.js';

const MediaIdSchema = z.uuid();

/** Photo uploads: ask for a URL, PUT the file to storage, complete, poll until ready. */
@ApiTags('media')
@ApiBearerAuth()
@Controller('media')
export class MediaController {
  constructor(private readonly media: MediaService) {}

  @Post('upload-url')
  // The URL ends after 10 minutes. Then the same key gets a new one for the same upload.
  @Idempotent('media.upload', { ttlSec: UPLOAD_URL_TTL_SEC - 60 })
  @HttpCode(200)
  @ApiOperation({
    summary: 'Get a URL to upload one photo to',
    description:
      'PUT the file to `uploadUrl` with exactly the given `headers`, then call complete. The URL works for 10 minutes and only for the announced size and type. If you already uploaded this file, `uploadUrl` is null and `mediaId` is the earlier upload. New files count towards the daily photo limit.',
  })
  @ApiResponse({ status: 200, standardSchema: UploadUrlResponseSchema })
  @ApiResponse({ status: 429, standardSchema: ErrorResponseSchema })
  createUpload(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: UploadUrlBodySchema }) body: UploadUrlBody,
  ): Promise<UploadUrlResponse> {
    return this.media.createUpload(user, body);
  }

  @Post(':id/complete')
  @HttpCode(202)
  @ApiOperation({ summary: 'Report that the upload is finished and start processing it' })
  @ApiResponse({ status: 202, standardSchema: MediaSchema })
  @ApiResponse({ status: 404, standardSchema: ErrorResponseSchema })
  @ApiResponse({
    status: 409,
    standardSchema: ErrorResponseSchema,
    description: 'MEDIA_NOT_UPLOADED, MEDIA_SIZE_MISMATCH',
  })
  complete(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: MediaIdSchema }) id: string,
  ): Promise<Media> {
    return this.media.complete(user, id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Status and variants of one of your uploads' })
  @ApiResponse({ status: 200, standardSchema: MediaSchema })
  @ApiResponse({ status: 404, standardSchema: ErrorResponseSchema })
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: MediaIdSchema }) id: string,
  ): Promise<Media> {
    return this.media.get(user, id);
  }
}
