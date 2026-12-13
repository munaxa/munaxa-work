import {
  Controller,
  Delete,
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
} from '@nestjs/common';
import { ApiForbiddenResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdentityDispatcher } from '@work/identity';
import type { Request } from 'express';

import { accountsOf, recordLogin } from './employee-logins.accounts.js';
import { forbidden } from './employee-logins.refusals.js';
import { IdentityAccountsClient } from './identity-accounts.client.js';
import { PlatformPermissionChecker } from './permission-checker.js';
import {
  EMPLOYEE_LOGIN,
  WORK_ROLES_CLIENT,
  WORK_ROLES_LIMITER,
  roleCallFor,
  type WorkRolesLimiter,
} from './work-role-calls.js';

/**
 * End a leaver's sign-in, or let them back in (owner decision, 13 Dec 2026: the Work app stays
 * signed in until Sign out, so HR needs a way to end a person's access).
 *
 *     POST   /api/v1/identity/members/:membershipId/sign-in-block   end every sign-in, refuse new ones
 *     DELETE /api/v1/identity/members/:membershipId/sign-in-block   let them sign in again
 *
 * Needs `identity.employee-login.manage` (sensitive: a second factor). Work adds only the tenant:
 * the account is this tenant's member's, never one the caller names. Identity decides again (HR
 * only for employee-only logins, never oneself, an administrator or a privileged role) and audits.
 */
@Injectable()
export class EmployeeLoginBlockService {
  private readonly checker = new PlatformPermissionChecker();
  private readonly logger = new Logger('EmployeeLogins');

  public constructor(
    @Inject(IdentityDispatcher) private readonly dispatcher: IdentityDispatcher,
    @Inject(WORK_ROLES_CLIENT) private readonly identity: IdentityAccountsClient,
    @Optional() @Inject(WORK_ROLES_LIMITER) private readonly limiter?: WorkRolesLimiter,
  ) {}

  public async set(
    request: Request,
    membershipId: string,
    blocked: boolean,
  ): Promise<Record<string, unknown>> {
    if (!(await this.checker.holds(EMPLOYEE_LOGIN))) throw forbidden(EMPLOYEE_LOGIN);
    const call = roleCallFor(request, this.limiter);
    const [account] = await accountsOf(this.dispatcher, [membershipId]);
    if (account === undefined) throw new NotFoundException('No such membership.');
    const answer = await this.identity.blockSignIn(call, account.platformUserId, blocked);
    recordLogin(this.logger, blocked ? 'sign-in-block' : 'sign-in-unblock', membershipId, 'done');
    return { membershipId, blocked: answer.blocked, sessionsEnded: answer.sessionsEnded };
  }
}

@ApiTags('identity')
@ApiForbiddenResponse({ description: 'Requires `identity.employee-login.manage`.' })
@Controller({ path: 'identity', version: '1' })
export class EmployeeLoginBlockController {
  public constructor(
    @Inject(EmployeeLoginBlockService) private readonly blocks: EmployeeLoginBlockService,
  ) {}

  @Post('members/:membershipId/sign-in-block')
  @HttpCode(200)
  @ApiOperation({
    summary: "End a member's sign-in everywhere and refuse new ones (owner decision 13 Dec 2026)",
  })
  @ApiOkResponse({ description: '`{ membershipId, blocked: true, sessionsEnded }`' })
  public async block(
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
    @Req() request: Request,
  ): Promise<unknown> {
    return this.blocks.set(request, membershipId, true);
  }

  @Delete('members/:membershipId/sign-in-block')
  @HttpCode(200)
  @ApiOperation({ summary: 'Let a member whose sign-in was ended sign in again' })
  @ApiOkResponse({ description: '`{ membershipId, blocked: false, sessionsEnded: 0 }`' })
  public async unblock(
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
    @Req() request: Request,
  ): Promise<unknown> {
    return this.blocks.set(request, membershipId, false);
  }
}
