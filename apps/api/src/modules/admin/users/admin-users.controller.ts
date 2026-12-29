import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import {
  AdminUserSchema,
  BanUserBodySchema,
  ErrorResponseSchema,
  LimitUserBodySchema,
  SuspendUserBodySchema,
  UnbanUserBodySchema,
  UserBadgeBodySchema,
  UserRestrictionSchema,
} from '@celis/contracts';
import type {
  AdminUser,
  BanUserBody,
  LimitUserBody,
  SuspendUserBody,
  UnbanUserBody,
  UserBadgeBody,
  UserRestriction,
} from '@celis/contracts';

import { CurrentStaff, StaffOnly } from '../../../common/auth/staff.js';

import { AdminUsersService } from './admin-users.service.js';

import type { StaffActor } from '../../../common/auth/staff.js';

const NOT_FOUND = { status: 404, standardSchema: ErrorResponseSchema };
const CONFLICT = {
  status: 409,
  standardSchema: ErrorResponseSchema,
  description: 'CASE_CLAIMED, CONFLICT (restricted already, or not at all)',
};
const RESTRICTED = { status: 200, standardSchema: UserRestrictionSchema };

/** Staff members can only be restricted by a higher role. */
@ApiTags('admin')
@StaffOnly()
@Controller('admin/users/:id')
export class AdminUsersController {
  constructor(private readonly users: AdminUsersService) {}

  @Get()
  @ApiOperation({ summary: 'History, listings, reports and linked accounts of a user' })
  @ApiResponse({ status: 200, standardSchema: AdminUserSchema })
  @ApiResponse(NOT_FOUND)
  get(@Param('id', { schema: z.uuid() }) id: string): Promise<AdminUser> {
    return this.users.get(id);
  }

  @Post('limit')
  @HttpCode(200)
  @ApiOperation({ summary: 'Stop a user from posting, for some days or until it is lifted' })
  @ApiResponse(RESTRICTED)
  @ApiResponse(NOT_FOUND)
  @ApiResponse(CONFLICT)
  limit(
    @CurrentStaff() staff: StaffActor,
    @Param('id', { schema: z.uuid() }) id: string,
    @Body({ schema: LimitUserBodySchema }) body: LimitUserBody,
  ): Promise<UserRestriction> {
    return this.users.restrict(staff, id, { status: 'limited', ...body });
  }

  @StaffOnly('senior_moderator')
  @Post('suspend')
  @HttpCode(200)
  @ApiOperation({ summary: 'Sign a user out and hide their listings for some days' })
  @ApiResponse(RESTRICTED)
  @ApiResponse(NOT_FOUND)
  @ApiResponse(CONFLICT)
  suspend(
    @CurrentStaff() staff: StaffActor,
    @Param('id', { schema: z.uuid() }) id: string,
    @Body({ schema: SuspendUserBodySchema }) body: SuspendUserBody,
  ): Promise<UserRestriction> {
    return this.users.restrict(staff, id, { status: 'suspended', ...body });
  }

  @StaffOnly('senior_moderator')
  @Post('ban')
  @HttpCode(200)
  @ApiOperation({ summary: 'Ban a user for good, with phone number and devices' })
  @ApiResponse(RESTRICTED)
  @ApiResponse(NOT_FOUND)
  @ApiResponse(CONFLICT)
  ban(
    @CurrentStaff() staff: StaffActor,
    @Param('id', { schema: z.uuid() }) id: string,
    @Body({ schema: BanUserBodySchema }) body: BanUserBody,
  ): Promise<UserRestriction> {
    return this.users.restrict(staff, id, { status: 'banned', ...body });
  }

  @StaffOnly('senior_moderator')
  @Post('unban')
  @HttpCode(200)
  @ApiOperation({ summary: 'Lift a ban, a suspension or a limit' })
  @ApiResponse(RESTRICTED)
  @ApiResponse(NOT_FOUND)
  @ApiResponse(CONFLICT)
  unban(
    @CurrentStaff() staff: StaffActor,
    @Param('id', { schema: z.uuid() }) id: string,
    @Body({ schema: UnbanUserBodySchema }) { note }: UnbanUserBody,
  ): Promise<UserRestriction> {
    return this.users.unban(staff, id, note);
  }

  @StaffOnly('senior_moderator')
  @Post('badges')
  @HttpCode(204)
  @ApiOperation({ summary: 'Grant or revoke the pro seller badge. ID verification: Phase 2' })
  @ApiResponse({ status: 204, description: 'Saved' })
  @ApiResponse(NOT_FOUND)
  setBadge(
    @CurrentStaff() staff: StaffActor,
    @Param('id', { schema: z.uuid() }) id: string,
    @Body({ schema: UserBadgeBodySchema }) body: UserBadgeBody,
  ): Promise<void> {
    return this.users.setBadge(staff, id, body);
  }
}
