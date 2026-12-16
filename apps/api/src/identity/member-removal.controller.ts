import {
  Body,
  Controller,
  ForbiddenException,
  HttpCode,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UnprocessableEntityException,
  ValidationPipe,
} from '@nestjs/common';
import { ApiForbiddenResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  IdentityDispatcher,
  REMOVAL_REASON_MAX,
  unwrapOrThrow,
  type MemberPlatformAccount,
  type MemberPlatformAccountView,
  type RemoveOutsideMember,
} from '@work/identity';
import { IsString, MaxLength, MinLength } from 'class-validator';
import type { Request } from 'express';

import { PlatformPermissionChecker } from './permission-checker.js';
import {
  MANAGE,
  WORK_ROLES_CLIENT,
  WORK_ROLES_LIMITER,
  codeOf,
  roleCallFor,
  roleChangeLogger,
  type WorkRolesLimiter,
} from './work-role-calls.js';
import type { IdentityWorkRolesClient } from './work-roles.client.js';

/** The administrator role: never removed this way (Identity keeps the last one; Munaxa staff help). */
export const ADMINISTRATOR_ROLE = 'work-org-admin';
/** An employee's sign-in: they leave through their employment, never through this button. */
export const EMPLOYEE_ROLE = 'work-employee';

export class RemoveMemberBody {
  @IsString()
  @MinLength(1)
  @MaxLength(REMOVAL_REASON_MAX)
  public reason!: string;
}

interface Described {
  readonly employments?: readonly { readonly status: string }[];
}

const refused = (code: string, message: string): UnprocessableEntityException =>
  new UnprocessableEntityException({ message, code });

/**
 * "Remove from company" for an outside person (owner, 16 Dec 2026): somebody who signs in to Work
 * and holds roles, but has no job here, so they are not in Employees.
 *
 *     POST /api/v1/identity/members/:membershipId/removal  { reason }  → { membershipId, rolesRemoved, status }
 *
 * Needs `identity.membership.manage` (sensitive: a second factor). Refused, before anything changes,
 * for an administrator and for anybody with a job or the employee role. Then every Munaxa Work role
 * is taken away in Identity, one by one, so Identity's own rules apply to each (never oneself, a
 * confirmed session for privileged roles) and it audits each. Only when all are gone is the Work
 * membership ended (reason kept), which closes their portals and takes them off the list. A refusal
 * part-way leaves the membership as it was, so the administrator sees the person still there and
 * can try again. Their account and any other Munaxa app's roles are not touched.
 */
@Injectable()
export class MemberRemovalService {
  private readonly checker = new PlatformPermissionChecker();
  private readonly record = roleChangeLogger();
  private readonly logger = new Logger('WorkMemberRemoval');

  public constructor(
    @Inject(IdentityDispatcher) private readonly dispatcher: IdentityDispatcher,
    @Inject(WORK_ROLES_CLIENT) private readonly identity: IdentityWorkRolesClient,
    @Optional() @Inject(WORK_ROLES_LIMITER) private readonly limiter?: WorkRolesLimiter,
  ) {}

  public async remove(
    request: Request,
    membershipId: string,
    reason: string,
  ): Promise<Record<string, unknown>> {
    if (!(await this.checker.holds(MANAGE))) throw new ForbiddenException(`Requires ${MANAGE}.`);
    const call = roleCallFor(request, this.limiter);
    const account = await this.accountOf(membershipId);
    const described = unwrapOrThrow(
      await this.dispatcher.ask<Described>({ queryName: 'identity.describe-member', membershipId }),
    );
    if ((described.employments ?? []).some((link) => link.status === 'linked')) {
      throw refused(
        'work.remove_has_job',
        'This person has a job here. End their employment instead.',
      );
    }
    const held = await this.identity.memberRoles(call, account.platformUserId);
    const keys = held.roles.map((role) => role.key);
    if (keys.includes(ADMINISTRATOR_ROLE)) {
      throw refused(
        'work.remove_administrator',
        'An administrator cannot be removed. Take away the administrator role first, if another administrator remains.',
      );
    }
    if (keys.includes(EMPLOYEE_ROLE)) {
      throw refused(
        'work.remove_has_job',
        'This person is an employee. End their employment instead.',
      );
    }
    for (const key of keys) {
      try {
        await this.identity.change('DELETE', call, account.platformUserId, key);
        this.record('DELETE', membershipId, key, 'changed:removal', call.correlationId);
      } catch (error: unknown) {
        this.record('DELETE', membershipId, key, `refused:${codeOf(error)}`, call.correlationId);
        throw error;
      }
    }
    const ended = unwrapOrThrow(
      await this.dispatcher.send<{ status: string }>({
        commandName: 'identity.remove-outside-member',
        membershipId,
        reason,
      } satisfies RemoveOutsideMember),
    );
    this.logger.log(
      JSON.stringify({
        event: 'work.member_removed',
        membershipId,
        rolesRemoved: keys,
        identityCorrelationId: call.correlationId,
      }),
    );
    return { membershipId, rolesRemoved: keys, status: ended.status };
  }

  /** The member's account, found in this tenant only; the query itself requires `MANAGE`. */
  private async accountOf(membershipId: string): Promise<MemberPlatformAccountView> {
    const found = await this.dispatcher.ask<MemberPlatformAccountView, MemberPlatformAccount>({
      queryName: 'identity.member-platform-account',
      membershipId,
    });
    if (found.ok) return found.value;
    if (found.error.kind === 'forbidden') {
      throw new ForbiddenException(`Requires ${found.error.permission}.`);
    }
    throw new NotFoundException('No such membership.');
  }
}

@ApiTags('identity')
@ApiForbiddenResponse({
  description: 'Requires identity.membership.manage, or `work.mfa_required`.',
})
@Controller({ path: 'identity', version: '1' })
export class MemberRemovalController {
  public constructor(
    @Inject(MemberRemovalService) private readonly removals: MemberRemovalService,
  ) {}

  @Post('members/:membershipId/removal')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Remove an outside person from the company: every Work role, then the membership',
  })
  @ApiOkResponse({ description: '`{ membershipId, rolesRemoved, status: "ended" }`' })
  public async remove(
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
    @Body(
      new ValidationPipe({
        expectedType: RemoveMemberBody,
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    )
    body: RemoveMemberBody,
    @Req() request: Request,
  ): Promise<Record<string, unknown>> {
    return this.removals.remove(request, membershipId, body.reason.trim());
  }
}
