import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Injectable,
  Optional,
  Put,
  Req,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ApiForbiddenResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';

import { forbidden } from './employee-logins.refusals.js';
import { IdentityAccountsClient } from './identity-accounts.client.js';
import { PlatformPermissionChecker } from './permission-checker.js';
import { PASSWORD_RULES, type PasswordRule, type SignInRule } from './sign-in-rule.parse.js';
import {
  MANAGE,
  WORK_ROLES_CLIENT,
  WORK_ROLES_LIMITER,
  roleCallFor,
  type WorkRolesLimiter,
} from './work-role-calls.js';

/**
 * Settings > Sign-in (Identity ADR-0018, owner 14 Dec 2026): may people who have a passkey still
 * sign in with their password?
 *
 *     GET /api/v1/identity/sign-in-rule   { passkeysAvailable, passwordRule, stats }
 *     PUT /api/v1/identity/sign-in-rule   { passwordRule }: everyone | admins-and-hr | passkey-holders
 *
 * Needs `identity.membership.manage` (the company administrator). Identity decides again (its
 * administrator, a confirmed session), keeps the rule for the whole organisation and audits it.
 */
@Injectable()
export class SignInRuleService {
  private readonly checker = new PlatformPermissionChecker();

  public constructor(
    @Inject(WORK_ROLES_CLIENT) private readonly identity: IdentityAccountsClient,
    @Optional() @Inject(WORK_ROLES_LIMITER) private readonly limiter?: WorkRolesLimiter,
  ) {}

  public async read(request: Request): Promise<SignInRule> {
    if (!(await this.checker.holds(MANAGE))) throw forbidden(MANAGE);
    return this.identity.signInRule(roleCallFor(request, this.limiter));
  }

  public async change(request: Request, passwordRule: unknown): Promise<SignInRule> {
    if (!(await this.checker.holds(MANAGE))) throw forbidden(MANAGE);
    if (!PASSWORD_RULES.includes(passwordRule as PasswordRule)) {
      throw new UnprocessableEntityException({
        message: `passwordRule must be one of ${PASSWORD_RULES.join(', ')}.`,
        code: 'work.validation_failed',
      });
    }
    return this.identity.setSignInRule(
      roleCallFor(request, this.limiter),
      passwordRule as PasswordRule,
    );
  }
}

@ApiTags('identity')
@ApiForbiddenResponse({ description: 'Requires `identity.membership.manage`.' })
@Controller({ path: 'identity', version: '1' })
export class SignInRuleController {
  public constructor(@Inject(SignInRuleService) private readonly rules: SignInRuleService) {}

  @Get('sign-in-rule')
  @ApiOperation({ summary: 'Whether people with a passkey may still use their password' })
  @ApiOkResponse({ description: '`{ passkeysAvailable, passwordRule, stats }`' })
  public async read(@Req() request: Request): Promise<SignInRule> {
    return this.rules.read(request);
  }

  @Put('sign-in-rule')
  @HttpCode(200)
  @ApiOperation({ summary: 'Change the password rule (owner, 14 Dec 2026)' })
  @ApiOkResponse({ description: '`{ passkeysAvailable, passwordRule, stats }`' })
  public async change(
    @Body() body: { readonly passwordRule?: unknown },
    @Req() request: Request,
  ): Promise<SignInRule> {
    return this.rules.change(request, body?.passwordRule);
  }
}
