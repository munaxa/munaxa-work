import {
  Controller,
  Delete,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiForbiddenResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';

import { EmployeeNumberLoginsService } from './employee-logins.numbers.js';

/**
 * Employment numbers and setup codes (ADR-0083, owner request and decision of 2 Dec 2026).
 * Contract: `docs/ADMINISTRATION.md`, "Staff with no email address".
 *
 *     POST /api/v1/identity/members/:membershipId/setup-code                one-time setup code
 *     POST /api/v1/identity/employments/:employmentId/login/employee-number  number for a login
 *   DELETE /api/v1/identity/employments/:employmentId/login/employee-number  undo it (10 Dec 2026)
 *
 * All need `identity.membership.manage` (sensitive: a second factor); an HR officer adds logins but
 * an administrator gives the code (security review of walkthrough F5). Identity decides again as
 * the administrator, in their organisation, and audits.
 */
@ApiTags('identity')
@ApiForbiddenResponse({ description: 'Requires the permission named, or `work.mfa_required`.' })
@Controller({ path: 'identity', version: '1' })
export class EmployeeNumberLoginsController {
  public constructor(
    @Inject(EmployeeNumberLoginsService) private readonly numbers: EmployeeNumberLoginsService,
  ) {}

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
    return this.numbers.setupCode(request, membershipId);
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
    return this.numbers.useEmploymentNumber(request, employmentId);
  }

  @Delete('employments/:employmentId/login/employee-number')
  @HttpCode(200)
  @ApiOperation({
    summary:
      "Undo: this job's login stops signing in with an employee number; it keeps its email (owner pick 10 Dec 2026)",
  })
  @ApiOkResponse({ description: '`{ employmentId, membershipId, employeeNumber: null, changed }`' })
  public async stopEmploymentNumber(
    @Param('employmentId', ParseUUIDPipe) employmentId: string,
    @Req() request: Request,
  ): Promise<unknown> {
    return this.numbers.stopEmploymentNumber(request, employmentId);
  }
}
