import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import {
  AdminAttributeSchema,
  AdminCategoriesSchema,
  AdminCategorySchema,
  CreateAttributeBodySchema,
  CreateCategoryBodySchema,
  DeleteAttributeQuerySchema,
  OrderAttributesBodySchema,
  OrderCategoriesBodySchema,
  UpdateAttributeBodySchema,
  UpdateCategoryBodySchema,
} from '@celis/contracts';
import type {
  AdminAttribute,
  AdminCategories,
  AdminCategory,
  CreateAttributeBody,
  CreateCategoryBody,
  DeleteAttributeQuery,
  OrderAttributesBody,
  OrderCategoriesBody,
  UpdateAttributeBody,
  UpdateCategoryBody,
} from '@celis/contracts';

import { CurrentStaff, StaffOnly } from '../../common/auth/staff.js';
import { Idempotent } from '../../common/idempotency/idempotent.decorator.js';

import { AttributesAdminService } from './attributes-admin.service.js';
import { CategoriesAdminService } from './categories-admin.service.js';
import { CONFLICT, IN_USE, INVALID, NOT_FOUND } from './responses.js';

import type { StaffActor } from '../../common/auth/staff.js';

/** Changes are in GET /v1/categories, the posting checks and the search filters at once. */
@ApiTags('admin')
@StaffOnly('admin')
@Controller('admin')
export class CategoriesAdminController {
  constructor(
    private readonly categories: CategoriesAdminService,
    private readonly attributes: AttributesAdminService,
  ) {}

  @Get('categories')
  @ApiOperation({ summary: 'All categories with their attributes, in every language' })
  @ApiResponse({ status: 200, standardSchema: AdminCategoriesSchema })
  list(): Promise<AdminCategories> {
    return this.categories.list();
  }

  @Post('categories')
  @Idempotent('category.create')
  @ApiOperation({ summary: 'Add a category, after its siblings' })
  @ApiResponse({ status: 201, standardSchema: AdminCategorySchema })
  @ApiResponse(INVALID)
  @ApiResponse(CONFLICT)
  create(
    @CurrentStaff() staff: StaffActor,
    @Body({ schema: CreateCategoryBodySchema }) body: CreateCategoryBody,
  ): Promise<AdminCategory> {
    return this.categories.create(staff, body);
  }

  @Post('categories/order')
  @HttpCode(204)
  @ApiOperation({ summary: 'Put the categories of one parent in a new order' })
  @ApiResponse({ status: 204, description: 'Saved' })
  @ApiResponse(INVALID)
  @ApiResponse(CONFLICT)
  order(
    @CurrentStaff() staff: StaffActor,
    @Body({ schema: OrderCategoriesBodySchema }) body: OrderCategoriesBody,
  ): Promise<void> {
    return this.categories.order(staff, body);
  }

  @Patch('categories/:id')
  @ApiOperation({
    summary: 'Change, move, or switch a category on or off',
    description: 'Listings of a category that is switched off stay online until they expire.',
  })
  @ApiResponse({ status: 200, standardSchema: AdminCategorySchema })
  @ApiResponse(INVALID)
  @ApiResponse(NOT_FOUND)
  @ApiResponse(CONFLICT)
  update(
    @CurrentStaff() staff: StaffActor,
    @Param('id', { schema: z.uuid() }) id: string,
    @Body({ schema: UpdateCategoryBodySchema }) body: UpdateCategoryBody,
  ): Promise<AdminCategory> {
    return this.categories.update(staff, id, body);
  }

  @Delete('categories/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a category that was never used' })
  @ApiResponse({ status: 204, description: 'Deleted' })
  @ApiResponse(NOT_FOUND)
  @ApiResponse(CONFLICT)
  delete(
    @CurrentStaff() staff: StaffActor,
    @Param('id', { schema: z.uuid() }) id: string,
  ): Promise<void> {
    return this.categories.delete(staff, id);
  }

  @Post('categories/:id/attributes')
  @Idempotent('attribute.create')
  @ApiOperation({
    summary: 'Add a field to the posting form',
    description: 'Listings that are online stay valid without it, also when it is required.',
  })
  @ApiResponse({ status: 201, standardSchema: AdminAttributeSchema })
  @ApiResponse(INVALID)
  @ApiResponse(NOT_FOUND)
  @ApiResponse(CONFLICT)
  createAttribute(
    @CurrentStaff() staff: StaffActor,
    @Param('id', { schema: z.uuid() }) id: string,
    @Body({ schema: CreateAttributeBodySchema }) body: CreateAttributeBody,
  ): Promise<AdminAttribute> {
    return this.attributes.create(staff, id, body);
  }

  @Post('categories/:id/attributes/order')
  @HttpCode(204)
  @ApiOperation({ summary: 'Put the fields of the posting form in a new order' })
  @ApiResponse({ status: 204, description: 'Saved' })
  @ApiResponse(INVALID)
  @ApiResponse(NOT_FOUND)
  @ApiResponse(CONFLICT)
  orderAttributes(
    @CurrentStaff() staff: StaffActor,
    @Param('id', { schema: z.uuid() }) id: string,
    @Body({ schema: OrderAttributesBodySchema }) { ids }: OrderAttributesBody,
  ): Promise<void> {
    return this.attributes.order(staff, id, ids);
  }

  @Patch('attributes/:id')
  @ApiOperation({
    summary: 'Change a field',
    description: 'Key and type stay. Removing options that are in use needs `acknowledged`.',
  })
  @ApiResponse({ status: 200, standardSchema: AdminAttributeSchema })
  @ApiResponse(INVALID)
  @ApiResponse(NOT_FOUND)
  @ApiResponse(IN_USE)
  updateAttribute(
    @CurrentStaff() staff: StaffActor,
    @Param('id', { schema: z.uuid() }) id: string,
    @Body({ schema: UpdateAttributeBodySchema }) body: UpdateAttributeBody,
  ): Promise<AdminAttribute> {
    return this.attributes.update(staff, id, body);
  }

  @Delete('attributes/:id')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Remove a field from the posting form',
    description:
      'A required one, or one in use, needs `acknowledged=true`; the answer without it says what is affected. Listings keep their stored values.',
  })
  @ApiResponse({ status: 204, description: 'Deleted' })
  @ApiResponse(NOT_FOUND)
  @ApiResponse(IN_USE)
  deleteAttribute(
    @CurrentStaff() staff: StaffActor,
    @Param('id', { schema: z.uuid() }) id: string,
    @Query({ schema: DeleteAttributeQuerySchema }) { acknowledged }: DeleteAttributeQuery,
  ): Promise<void> {
    return this.attributes.delete(staff, id, acknowledged === 'true');
  }
}
