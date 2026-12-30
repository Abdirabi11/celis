import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import {
  BannedTermPageSchema,
  BannedTermSchema,
  BannedTermsQuerySchema,
  BannedTermsTestSchema,
  CreateBannedTermBodySchema,
  ErrorResponseSchema,
  TestBannedTermsBodySchema,
  UpdateBannedTermBodySchema,
} from '@celis/contracts';
import type {
  BannedTerm,
  BannedTermPage,
  BannedTermsQuery,
  BannedTermsTest,
  CreateBannedTermBody,
  TestBannedTermsBody,
  UpdateBannedTermBody,
} from '@celis/contracts';

import { CurrentStaff, StaffOnly } from '../../../common/auth/staff.js';
import { Idempotent } from '../../../common/idempotency/idempotent.decorator.js';
import { BannedTermsService } from '../../moderation/index.js';

import type { StaffActor } from '../../../common/auth/staff.js';

const INVALID = {
  status: 400,
  standardSchema: ErrorResponseSchema,
  description: 'VALIDATION_FAILED, also for a pattern that could be slow',
};
const NOT_FOUND = { status: 404, standardSchema: ErrorResponseSchema };
const EXISTS = { status: 409, standardSchema: ErrorResponseSchema, description: 'CONFLICT' };

/** Every moderator may read the list; one wrong term rejects many listings, so seniors edit it. */
@ApiTags('admin')
@StaffOnly('senior_moderator')
@Controller('admin/banned-terms')
export class BannedTermsController {
  constructor(private readonly terms: BannedTermsService) {}

  @StaffOnly()
  @Get()
  @ApiOperation({ summary: 'Words that block a listing or send it to review' })
  @ApiResponse({ status: 200, standardSchema: BannedTermPageSchema })
  list(
    @Query({ schema: BannedTermsQuerySchema }) query: BannedTermsQuery,
  ): Promise<BannedTermPage> {
    return this.terms.list(query);
  }

  @Post()
  @Idempotent('banned-term.create')
  @ApiOperation({
    summary: 'Add a term. It applies to the next listing',
    description:
      'A `regex` may use letters, `[abc]`, `\\d \\s \\w \\p{L}`, `.`, groups `(a|b)`, `?`, `{n}` and `{n,m}`, and must not have too many variants.',
  })
  @ApiResponse({ status: 201, standardSchema: BannedTermSchema })
  @ApiResponse(INVALID)
  @ApiResponse(EXISTS)
  create(
    @CurrentStaff() staff: StaffActor,
    @Body({ schema: CreateBannedTermBodySchema }) body: CreateBannedTermBody,
  ): Promise<BannedTerm> {
    return this.terms.create(staff, body);
  }

  @StaffOnly()
  @Post('test')
  @HttpCode(200)
  @ApiOperation({ summary: 'Where the terms, or one that is not saved yet, are in a text' })
  @ApiResponse({ status: 200, standardSchema: BannedTermsTestSchema })
  @ApiResponse(INVALID)
  test(
    @Body({ schema: TestBannedTermsBodySchema }) body: TestBannedTermsBody,
  ): Promise<BannedTermsTest> {
    return this.terms.test(body);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Change a term' })
  @ApiResponse({ status: 200, standardSchema: BannedTermSchema })
  @ApiResponse(INVALID)
  @ApiResponse(NOT_FOUND)
  @ApiResponse(EXISTS)
  update(
    @CurrentStaff() staff: StaffActor,
    @Param('id', { schema: z.uuid() }) id: string,
    @Body({ schema: UpdateBannedTermBodySchema }) body: UpdateBannedTermBody,
  ): Promise<BannedTerm> {
    return this.terms.update(staff, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a term' })
  @ApiResponse({ status: 204, description: 'Deleted' })
  @ApiResponse(NOT_FOUND)
  delete(
    @CurrentStaff() staff: StaffActor,
    @Param('id', { schema: z.uuid() }) id: string,
  ): Promise<void> {
    return this.terms.delete(staff, id);
  }
}
