import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import {
  AdminCitySchema,
  AdminDistrictSchema,
  AdminLocationsSchema,
  AdminRegionSchema,
  CreateCityBodySchema,
  CreateDistrictBodySchema,
  CreateRegionBodySchema,
  UpdateCityBodySchema,
  UpdateDistrictBodySchema,
  UpdateRegionBodySchema,
} from '@celis/contracts';
import type {
  AdminCity,
  AdminDistrict,
  AdminLocations,
  AdminRegion,
  CreateCityBody,
  CreateDistrictBody,
  CreateRegionBody,
  UpdateCityBody,
  UpdateDistrictBody,
  UpdateRegionBody,
} from '@celis/contracts';

import { CurrentStaff, StaffOnly } from '../../common/auth/staff.js';
import { Idempotent } from '../../common/idempotency/idempotent.decorator.js';

import { LocationsAdminService } from './locations-admin.service.js';
import { CONFLICT, INVALID, NOT_FOUND } from './responses.js';

import type { StaffActor } from '../../common/auth/staff.js';

@ApiTags('admin')
@StaffOnly('admin')
@Controller('admin')
export class LocationsAdminController {
  constructor(private readonly locations: LocationsAdminService) {}

  @Get('locations')
  @ApiOperation({ summary: 'All regions, cities and districts, in every language' })
  @ApiResponse({ status: 200, standardSchema: AdminLocationsSchema })
  list(): Promise<AdminLocations> {
    return this.locations.list();
  }

  @Post('regions')
  @Idempotent('region.create')
  @ApiOperation({ summary: 'Add a region' })
  @ApiResponse({ status: 201, standardSchema: AdminRegionSchema })
  @ApiResponse(INVALID)
  @ApiResponse(CONFLICT)
  createRegion(
    @CurrentStaff() staff: StaffActor,
    @Body({ schema: CreateRegionBodySchema }) body: CreateRegionBody,
  ): Promise<AdminRegion> {
    return this.locations.createRegion(staff, body);
  }

  @Patch('regions/:id')
  @ApiOperation({ summary: 'Rename a region' })
  @ApiResponse({ status: 200, standardSchema: AdminRegionSchema })
  @ApiResponse(INVALID)
  @ApiResponse(NOT_FOUND)
  updateRegion(
    @CurrentStaff() staff: StaffActor,
    @Param('id', { schema: z.uuid() }) id: string,
    @Body({ schema: UpdateRegionBodySchema }) body: UpdateRegionBody,
  ): Promise<AdminRegion> {
    return this.locations.updateRegion(staff, id, body);
  }

  @Delete('regions/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a region that nobody uses' })
  @ApiResponse({ status: 204, description: 'Deleted' })
  @ApiResponse(NOT_FOUND)
  @ApiResponse(CONFLICT)
  deleteRegion(
    @CurrentStaff() staff: StaffActor,
    @Param('id', { schema: z.uuid() }) id: string,
  ): Promise<void> {
    return this.locations.deleteRegion(staff, id);
  }

  @Post('cities')
  @Idempotent('city.create')
  @ApiOperation({ summary: 'Add a city' })
  @ApiResponse({ status: 201, standardSchema: AdminCitySchema })
  @ApiResponse(INVALID)
  @ApiResponse(CONFLICT)
  createCity(
    @CurrentStaff() staff: StaffActor,
    @Body({ schema: CreateCityBodySchema }) body: CreateCityBody,
  ): Promise<AdminCity> {
    return this.locations.createCity(staff, body);
  }

  @Patch('cities/:id')
  @ApiOperation({ summary: 'Change a city, or open and close it for new listings' })
  @ApiResponse({ status: 200, standardSchema: AdminCitySchema })
  @ApiResponse(INVALID)
  @ApiResponse(NOT_FOUND)
  updateCity(
    @CurrentStaff() staff: StaffActor,
    @Param('id', { schema: z.uuid() }) id: string,
    @Body({ schema: UpdateCityBodySchema }) body: UpdateCityBody,
  ): Promise<AdminCity> {
    return this.locations.updateCity(staff, id, body);
  }

  @Delete('cities/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a city that nobody uses' })
  @ApiResponse({ status: 204, description: 'Deleted' })
  @ApiResponse(NOT_FOUND)
  @ApiResponse(CONFLICT)
  deleteCity(
    @CurrentStaff() staff: StaffActor,
    @Param('id', { schema: z.uuid() }) id: string,
  ): Promise<void> {
    return this.locations.deleteCity(staff, id);
  }

  @Post('districts')
  @Idempotent('district.create')
  @ApiOperation({ summary: 'Add a district' })
  @ApiResponse({ status: 201, standardSchema: AdminDistrictSchema })
  @ApiResponse(INVALID)
  @ApiResponse(CONFLICT)
  createDistrict(
    @CurrentStaff() staff: StaffActor,
    @Body({ schema: CreateDistrictBodySchema }) body: CreateDistrictBody,
  ): Promise<AdminDistrict> {
    return this.locations.createDistrict(staff, body);
  }

  @Patch('districts/:id')
  @ApiOperation({ summary: 'Change a district' })
  @ApiResponse({ status: 200, standardSchema: AdminDistrictSchema })
  @ApiResponse(INVALID)
  @ApiResponse(NOT_FOUND)
  updateDistrict(
    @CurrentStaff() staff: StaffActor,
    @Param('id', { schema: z.uuid() }) id: string,
    @Body({ schema: UpdateDistrictBodySchema }) body: UpdateDistrictBody,
  ): Promise<AdminDistrict> {
    return this.locations.updateDistrict(staff, id, body);
  }

  @Delete('districts/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a district that nobody uses' })
  @ApiResponse({ status: 204, description: 'Deleted' })
  @ApiResponse(NOT_FOUND)
  @ApiResponse(CONFLICT)
  deleteDistrict(
    @CurrentStaff() staff: StaffActor,
    @Param('id', { schema: z.uuid() }) id: string,
  ): Promise<void> {
    return this.locations.deleteDistrict(staff, id);
  }
}
