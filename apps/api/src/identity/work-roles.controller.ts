import {
  BadRequestException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Inject,
  NotFoundException,
  Optional,
  Param,
  ParseUUIDPipe,
  Put,
  Req,
} from '@nestjs/common';
import { ApiForbiddenResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  IdentityDispatcher,
  type MemberPlatformAccount,
  type MemberPlatformAccountView,
} from '@work/identity';
import type { Request } from 'express';

import { PlatformPermissionChecker } from './permission-checker.js';
import {
  MANAGE,
  WORK_ROLES_CLIENT,
  WORK_ROLES_LIMITER,
  codeOf,
  memberNotActive,
  roleCallFor,
  roleChangeLogger,
  type WorkRolesLimiter,
} from './work-role-calls.js';
import { IdentityWorkRolesClient, WORK_ROLE_KEY } from './work-roles.client.js';

/**
 * A company administrator gives and takes a member's Munaxa Work roles (C-3, L-2; ADR-0081).
 *
 * Identity owns the roles and decides every change (ADR-0009 there); this is the tenant-bound
 * front door the administration screen calls. Every route needs `identity.membership.manage`,
 * which a session holds only after a second factor (H-5), and the member is named by a membership
 * of the current tenant, so another tenant's member is "not found" here before Identity is asked.
 */
@ApiTags('identity')
@ApiForbiddenResponse({
  description: 'Requires identity.membership.manage, or `work.mfa_required`.',
})
@Controller({ path: 'identity', version: '1' })
export class WorkRolesController {
  private readonly checker = new PlatformPermissionChecker();
  private readonly record = roleChangeLogger();

  public constructor(
    @Inject(IdentityDispatcher) private readonly dispatcher: IdentityDispatcher,
    @Inject(WORK_ROLES_CLIENT) private readonly identity: IdentityWorkRolesClient,
    @Optional() @Inject(WORK_ROLES_LIMITER) private readonly limiter?: WorkRolesLimiter,
  ) {}

  @Get('work-roles')
  @ApiOperation({ summary: 'The Munaxa Work roles an administrator can give in this organisation' })
  @ApiOkResponse({ description: '`{ roles: [{ key, name, description, requiresMfa }] }`' })
  public async roles(@Req() request: Request): Promise<unknown> {
    await this.administering();
    return { roles: await this.identity.roles(roleCallFor(request, this.limiter, 'read')) };
  }

  @Get('members/:membershipId/work-roles')
  @ApiOperation({ summary: 'The Munaxa Work roles one member holds' })
  @ApiOkResponse({
    description: '`{ membershipId, identifier, status, roles: [{ key, assignedAt }] }`',
  })
  public async memberRoles(
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
    @Req() request: Request,
  ): Promise<unknown> {
    const call = roleCallFor(request, this.limiter, 'read');
    const account = await this.accountOf(membershipId);
    const held = await this.identity.memberRoles(call, account.platformUserId);
    return { membershipId, identifier: held.identifier, status: held.status, roles: held.roles };
  }

  @Put('members/:membershipId/work-roles/:roleKey')
  @ApiOperation({ summary: 'Give a member a Munaxa Work role (idempotent)' })
  @ApiOkResponse({ description: '`{ membershipId, role, changed }`' })
  public async give(
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
    @Param('roleKey') roleKey: string,
    @Req() request: Request,
  ): Promise<unknown> {
    return this.change('PUT', membershipId, roleKey, request);
  }

  @Delete('members/:membershipId/work-roles/:roleKey')
  @ApiOperation({ summary: 'Take a Munaxa Work role away from a member (idempotent)' })
  @ApiOkResponse({ description: '`{ membershipId, role, changed }`' })
  public async take(
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
    @Param('roleKey') roleKey: string,
    @Req() request: Request,
  ): Promise<unknown> {
    return this.change('DELETE', membershipId, roleKey, request);
  }

  private async change(
    method: 'PUT' | 'DELETE',
    membershipId: string,
    roleKey: string,
    request: Request,
  ): Promise<unknown> {
    if (!WORK_ROLE_KEY.test(roleKey)) throw new BadRequestException('roleKey: is not a Work role');
    const call = roleCallFor(request, this.limiter);
    const account = await this.accountOf(membershipId);
    // Review L-4: only a membership that may act is given a role; taking one away stays open.
    if (method === 'PUT' && !account.active) {
      const refused = 'refused:work.member_not_active';
      this.record(method, membershipId, roleKey, refused, call.correlationId);
      throw memberNotActive();
    }
    try {
      const result = await this.identity.change(method, call, account.platformUserId, roleKey);
      const outcome = result.changed ? 'changed' : 'unchanged';
      this.record(method, membershipId, roleKey, outcome, call.correlationId);
      return { membershipId, role: result.role, changed: result.changed };
    } catch (error: unknown) {
      this.record(method, membershipId, roleKey, `refused:${codeOf(error)}`, call.correlationId);
      throw error;
    }
  }

  private async administering(): Promise<void> {
    if (!(await this.checker.holds(MANAGE))) throw new ForbiddenException(`Requires ${MANAGE}.`);
  }

  /** The member's account, found in this tenant only; the query itself requires `MANAGE`. */
  private async accountOf(membershipId: string): Promise<MemberPlatformAccountView> {
    const found = await this.dispatcher.ask<MemberPlatformAccountView, MemberPlatformAccount>({
      queryName: 'identity.member-platform-account',
      membershipId,
    });
    if (found.ok) return found.value;
    // The same wording every module's `unwrapOrThrow` uses, so the MFA mapping applies (H-5).
    if (found.error.kind === 'forbidden') {
      throw new ForbiddenException(`Requires ${found.error.permission}.`);
    }
    throw new NotFoundException('No such membership.');
  }
}
