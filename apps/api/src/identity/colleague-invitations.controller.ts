import {
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Inject,
  Logger,
  Optional,
  Post,
  Req,
  Res,
  ValidationPipe,
} from '@nestjs/common';
import { ApiForbiddenResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  IdentityDispatcher,
  unwrapOrThrow,
  type AccountMembership,
  type AdmitMember,
} from '@work/identity';
import type { Request, Response } from 'express';

import { InviteColleagueBody } from './colleague-invitations.dto.js';
import {
  isCaller,
  isUniqueViolation,
  principalOf,
  sameAddress,
} from './employee-logins.refusals.js';
import { IdentityAccountsClient } from './identity-accounts.client.js';
import { PlatformPermissionChecker } from './permission-checker.js';
import {
  MANAGE,
  WORK_ROLES_CLIENT,
  WORK_ROLES_LIMITER,
  roleCallFor,
  type WorkRolesLimiter,
} from './work-role-calls.js';
import { WORK_ROLE_KEY } from './work-roles.client.js';

/**
 * "Invite a colleague" on Roles and access (new-customer walkthrough E2, owner decision of 2 Dec
 * 2026: the owner invites their colleagues, for example the HR manager, who then adds employees).
 *
 * Before this, a new organisation administrator could not bring anybody in: "Add employee login"
 * needs a job, a job needs a person, and adding people is HR's grant, which the administrator does
 * not hold. Now the administrator names an address, a name and one Work role; Identity makes the
 * sign-in with that role and emails the person a link to choose their password; Work admits the
 * account as a member of this company.
 *
 * Who may: `identity.membership.manage` only (the administrator; sensitive, so a second factor),
 * the grant that already gives and removes every Work role on the same screen, so this adds no
 * power the caller did not have. Identity decides again, as the caller, in their own organisation:
 * self-assignment, segregation of duties and a recent sign-in for a privileged role are all its
 * refusals. Never the caller's own address or account. Each step is idempotent, so a retry after
 * any failure finishes the job and invites nobody twice.
 */
@ApiTags('identity')
@ApiForbiddenResponse({ description: 'Requires `identity.membership.manage`.' })
@Controller({ path: 'identity', version: '1' })
export class ColleagueInvitationsController {
  private readonly checker = new PlatformPermissionChecker();
  private readonly logger = new Logger('ColleagueInvitations');

  public constructor(
    @Inject(IdentityDispatcher) private readonly dispatcher: IdentityDispatcher,
    @Inject(WORK_ROLES_CLIENT) private readonly identity: IdentityAccountsClient,
    @Optional() @Inject(WORK_ROLES_LIMITER) private readonly limiter?: WorkRolesLimiter,
  ) {}

  @Post('colleagues')
  @ApiOperation({ summary: 'Invite a colleague to this company with one Work role' })
  @ApiOkResponse({
    description:
      '`201` when made now, `200` when it already existed: `{ membershipId, accountId, login, role, roleChanged }`',
  })
  public async invite(
    @Body(
      new ValidationPipe({
        expectedType: InviteColleagueBody,
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    )
    body: InviteColleagueBody,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<Record<string, unknown>> {
    if (!(await this.checker.holds(MANAGE))) throw new ForbiddenException(`Requires ${MANAGE}.`);
    if (!WORK_ROLE_KEY.test(body.role)) throw new ForbiddenException('role: is not a Work role');
    const email = body.email.trim();
    const principal = principalOf(request);
    if (sameAddress(principal?.email, email)) throw isCaller();

    const call = roleCallFor(request, this.limiter);
    const added = await this.identity.addLogin(call, {
      email,
      role: body.role,
      displayName: body.displayName.trim(),
      ...(body.locale === undefined ? {} : { locale: body.locale }),
    });
    if (added.accountId === principal?.platformUserId) throw isCaller();

    const membershipId = await this.admit(added.accountId);
    this.logger.log({ event: 'colleague.invite', role: body.role, outcome: added.result });
    response.status(added.created ? 201 : 200);
    return {
      membershipId,
      accountId: added.accountId,
      login: added.result,
      emailVerified: added.emailVerified,
      role: body.role,
      roleChanged: added.roleChanged ?? added.created,
    };
  }

  /** Work's half: the account becomes a member of this tenant (or rejoins), idempotently. */
  private async admit(platformUserId: string): Promise<string> {
    const current = unwrapOrThrow(
      await this.dispatcher.ask<{ readonly membershipId: string } | null, AccountMembership>({
        queryName: 'identity.account-membership',
        platformUserId,
      }),
    );
    if (current !== null) return current.membershipId;
    try {
      const admitted = unwrapOrThrow(
        await this.dispatcher.send<{ readonly membershipId: string }, AdmitMember>({
          commandName: 'identity.admit-member',
          platformUserId,
        }),
      );
      return admitted.membershipId;
    } catch (error: unknown) {
      if (isUniqueViolation(error)) {
        throw new ConflictException({
          message: 'This person was admitted by another request a moment ago.',
          code: 'work.member_conflict',
        });
      }
      throw error;
    }
  }
}
