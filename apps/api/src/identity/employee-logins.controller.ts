import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  ValidationPipe,
} from '@nestjs/common';
import { ApiForbiddenResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';

import { AddEmployeeLoginBody, MemberSignInsQuery } from './employee-logins.dto.js';
import { EmployeeLoginsService } from './employee-logins.service.js';

/** Named types, so the checks hold even where no decorator metadata is emitted. */
const validated = (expectedType: new () => object): ValidationPipe =>
  new ValidationPipe({
    expectedType,
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

/**
 * "Add employee login" and the sign-in side of the member list (walkthrough C-1, ADR-0082).
 * Contract: `docs/ADMINISTRATION.md`, "Adding an employee's login".
 *
 *     POST   /api/v1/identity/employee-logins                              add (invite or link)
 *     POST   /api/v1/identity/members/:membershipId/login-invitation       send the invitation again
 *     DELETE /api/v1/identity/members/:membershipId/login-invitation       withdraw an unused one
 *     POST   /api/v1/identity/members/:membershipId/two-step-reset         reset a lost two-step sign-in
 *     GET    /api/v1/identity/member-sign-ins?membershipIds=a,b            email, name, invitation
 *     GET    /api/v1/identity/employments/:employmentId/login              whether a job has a login
 *
 * Writes need `identity.membership.manage` (sensitive: a second factor); the reads need
 * `identity.membership.read`. Identity decides again as the administrator, in their organisation.
 */
@ApiTags('identity')
@ApiForbiddenResponse({ description: 'Requires the permission named, or `work.mfa_required`.' })
@Controller({ path: 'identity', version: '1' })
export class EmployeeLoginsController {
  public constructor(
    @Inject(EmployeeLoginsService) private readonly logins: EmployeeLoginsService,
  ) {}

  @Post('employee-logins')
  @ApiOperation({ summary: 'Give an employee a Munaxa sign-in, invited to choose their password' })
  @ApiOkResponse({
    description:
      '`201` when made now, `200` when it already existed: `{ membershipId, accountId, employmentId, login, emailVerified, role, created }`',
  })
  public async add(
    @Body(validated(AddEmployeeLoginBody)) body: AddEmployeeLoginBody,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    const answer = await this.logins.add(request, {
      employmentId: body.employmentId,
      ...(body.email === undefined ? {} : { email: body.email.trim() }),
      ...(body.displayName === undefined ? {} : { displayName: body.displayName.trim() }),
      ...(body.locale === undefined ? {} : { locale: body.locale }),
    });
    response.status(answer.created === true ? 201 : 200);
    return answer;
  }

  @Post('members/:membershipId/login-invitation')
  @HttpCode(200)
  @ApiOperation({ summary: 'Send the login invitation again (unused invitations only)' })
  @ApiOkResponse({ description: '`{ membershipId, invitation: "sent" }`' })
  public async resend(
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
    @Req() request: Request,
  ): Promise<unknown> {
    return this.logins.resend(request, membershipId);
  }

  @Delete('members/:membershipId/login-invitation')
  @ApiOperation({ summary: 'Withdraw an unused login invitation; its links stop working' })
  @ApiOkResponse({
    description:
      '`{ membershipId, invitation: "withdrawn", rolesRemoved, membershipEnded, linksEnded }`',
  })
  public async withdraw(
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
    @Req() request: Request,
  ): Promise<unknown> {
    return this.logins.withdraw(request, membershipId);
  }

  @Post('members/:membershipId/two-step-reset')
  @HttpCode(200)
  @ApiOperation({
    summary:
      "Reset a member's two-step sign-in (lost phone and codes); another administrator's needs a second administrator",
  })
  @ApiOkResponse({
    description:
      '`{ membershipId, twoStep: "reset", notified }`, or `{ membershipId, twoStep: "approval-needed", expiresAt }` when a second administrator must ask too',
  })
  public async resetTwoStep(
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
    @Req() request: Request,
  ): Promise<unknown> {
    return this.logins.resetTwoStep(request, membershipId);
  }

  @Post('members/:membershipId/setup-code')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'A one-time setup code for a member with no email address, to choose their own password (ADR-0083)',
  })
  @ApiOkResponse({
    description:
      '`{ membershipId, code, expiresAt, organisation, employeeNumber }`. Shown once; never stored by Work.',
  })
  public async setupCode(
    @Param('membershipId', ParseUUIDPipe) membershipId: string,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<unknown> {
    response.setHeader('cache-control', 'no-store');
    return this.logins.setupCode(request, membershipId);
  }

  @Post('employments/:employmentId/login/employee-number')
  @HttpCode(200)
  @ApiOperation({
    summary: "Let this job's login sign in with the job's employment number too (ADR-0083)",
  })
  @ApiOkResponse({ description: '`{ employmentId, membershipId, employeeNumber, changed }`' })
  public async useEmploymentNumber(
    @Param('employmentId', ParseUUIDPipe) employmentId: string,
    @Req() request: Request,
  ): Promise<unknown> {
    return this.logins.useEmploymentNumber(request, employmentId);
  }

  @Get('member-sign-ins')
  @ApiOperation({ summary: "Members' sign-in address, name and invitation state, from Identity" })
  @ApiOkResponse({
    description:
      '`{ members: [{ membershipId, membershipStatus, email, displayName, emailVerified, invitationPending, accountStatus }] }`',
  })
  public async signIns(
    @Query(validated(MemberSignInsQuery)) query: MemberSignInsQuery,
    @Req() request: Request,
  ): Promise<unknown> {
    return this.logins.directory(request, query.membershipIds.split(','));
  }

  @Get('employments/:employmentId/login')
  @ApiOperation({ summary: 'Whether this job has a login, and whose ("Signs in as …")' })
  @ApiOkResponse({
    description:
      '`{ employmentId, hasLogin: false }` or `{ employmentId, hasLogin: true, membershipId, memberStatus, email, displayName, emailVerified, invitationPending, accountStatus }`',
  })
  public async employmentLogin(
    @Param('employmentId', ParseUUIDPipe) employmentId: string,
    @Req() request: Request,
  ): Promise<unknown> {
    return this.logins.employmentLogin(request, employmentId);
  }
}
