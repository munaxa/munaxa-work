import {
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Inject,
  Optional,
  Post,
  Req,
  UnprocessableEntityException,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import {
  AdmitMemberBody,
  IdentityDispatcher,
  unwrapOrThrow,
  type AdmitMember,
} from '@work/identity';
import type { Request } from 'express';

import { IdentityAccountsClient } from './identity-accounts.client.js';
import { PlatformPermissionChecker } from './permission-checker.js';
import {
  MANAGE,
  WORK_ROLES_CLIENT,
  WORK_ROLES_LIMITER,
  roleCallFor,
  type WorkRolesLimiter,
} from './work-role-calls.js';

/** Postgres unique violation: a race the loser is told about, never a 500. */
const isUniqueViolation = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === '23505';

/** The same refusal whether the account is unknown, in another organisation, or disabled. */
const unknownAccount = (): UnprocessableEntityException =>
  new UnprocessableEntityException({
    message: 'No usable Munaxa sign-in with that identifier exists in your organisation.',
    code: 'work.platform_account_unknown',
  });

/**
 * Admitting somebody whose Identity account is already known (walkthrough M-4).
 *
 * Before: any string was admitted, and an account already a member somewhere Work's row-level
 * security does not show hit the unique key and answered 500. Now Identity is asked first, as the
 * administrator, in their own organisation: an identifier Identity does not know there, or knows
 * as disabled, is one neutral 422, so the answer says nothing about other organisations. A race
 * that still reaches the unique key is a 409, never a 500.
 */
@ApiTags('identity')
@Controller({ path: 'identity/members', version: '1' })
export class MemberAdmissionController {
  private readonly checker = new PlatformPermissionChecker();

  public constructor(
    @Inject(IdentityDispatcher) private readonly dispatcher: IdentityDispatcher,
    @Inject(WORK_ROLES_CLIENT) private readonly identity: IdentityAccountsClient,
    @Optional() @Inject(WORK_ROLES_LIMITER) private readonly limiter?: WorkRolesLimiter,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Admit somebody whose Identity account in this organisation is known' })
  @ApiOkResponse({ description: 'The membership, admitted or readmitted.' })
  @ApiBadRequestResponse({ description: 'The request was malformed.' })
  @ApiUnprocessableEntityResponse({
    description: '`work.platform_account_unknown`, or a business rule refused it.',
  })
  public async admit(
    @Body(
      new ValidationPipe({
        expectedType: AdmitMemberBody,
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    )
    body: AdmitMemberBody,
    @Req() request: Request,
  ): Promise<unknown> {
    if (!(await this.checker.holds(MANAGE))) throw new ForbiddenException(`Requires ${MANAGE}.`);
    const platformUserId = body.platformUserId.trim();
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(platformUserId)) throw unknownAccount();
    const [account] = await this.identity.directory(roleCallFor(request, this.limiter), [
      platformUserId,
    ]);
    if (account?.accountId !== platformUserId || account.status !== 'active') {
      throw unknownAccount();
    }
    try {
      return unwrapOrThrow(
        await this.dispatcher.send({
          commandName: 'identity.admit-member',
          platformUserId,
        } satisfies AdmitMember),
      );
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
