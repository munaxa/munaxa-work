import {
  Controller,
  Inject,
  NotFoundException,
  Optional,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import {
  IdentityDispatcher,
  unwrapOrThrow,
  type AcceptInvitation,
  type IdentityRequestContext,
} from '@work/identity';
import {
  currentContext,
  isSystemContext,
  runInContext,
  type PlatformPrincipal,
} from '@work/kernel';
import type { Environment } from '@work/config';
import type { Request } from 'express';
import type { Pool } from 'pg';

import { ENVIRONMENT } from '../configuration/environment.provider.js';
import type { CorrelatedRequest } from '../observability/correlation.middleware.js';
import { DATABASE_POOL } from '../persistence/database.module.js';
import { PrincipalRoute } from '../tenancy/principal-route.decorator.js';

import { grantsForSession } from './mfa-sensitive-permissions.js';
import { withSalaryRule } from './salary-permissions.js';
import { runWithGrants } from './request-grants.js';

/**
 * Accepting an invitation (walkthrough C-1, ADR-0082).
 *
 * The person accepting is, by definition, not a member yet, so the tenant middleware resolves no
 * tenant for them and every tenant-scoped route refused them: acceptance could be reached only by
 * people who no longer needed it. This route is a principal route, and finds the tenant itself:
 *
 * - **The tenant is the one bound to the token's organisation** (`app_bound_tenant_of`, ADR-0080),
 *   never one the request names. An invitation of another tenant is "not found".
 * - **The address is the one Identity checked.** `principal.email` is set only from Identity's
 *   introspection answer and only when `email_verified` is true (a used invitation or reset link,
 *   an operator's confirmation, company sign-in). Without one, acceptance is refused: an unchecked
 *   address is somebody's claim, not a fact.
 * - **The grants are the person's own**, from Identity, with sensitive ones withheld from a session
 *   without a second factor exactly as for every request; accepting needs
 *   `identity.invitation.accept` (in `work-employee`).
 *
 * A person who already is a member of the bound tenant accepts in that tenant's context, as before.
 */
@ApiTags('identity')
@Controller({ path: 'identity/invitations', version: '1' })
export class InvitationAcceptanceController {
  public constructor(
    @Inject(IdentityDispatcher) private readonly dispatcher: IdentityDispatcher,
    @Inject(DATABASE_POOL) private readonly pool: Pool,
    @Optional()
    @Inject(ENVIRONMENT)
    private readonly environment?: Pick<Environment, 'WORK_SENSITIVE_PERMISSIONS_MFA'>,
  ) {}

  @Post(':invitationId/acceptance')
  @PrincipalRoute()
  @ApiOperation({ summary: 'Accept an invitation as the authenticated person, member or not' })
  @ApiOkResponse({ description: 'The workforce user and the membership that now exist.' })
  @ApiUnauthorizedResponse({ description: 'Not signed in, or no checked address on the account.' })
  @ApiUnprocessableEntityResponse({
    description: 'Withdrawn, lapsed, already accepted, or addressed to somebody else.',
  })
  public async accept(
    @Param('invitationId', ParseUUIDPipe) invitationId: string,
    @Req() request: Request & IdentityRequestContext,
  ): Promise<unknown> {
    const principal = request.principal;
    if (principal === undefined) throw new UnauthorizedException('Not authenticated.');
    if (principal.email === undefined) {
      throw new UnauthorizedException({
        message:
          'Your Munaxa account has no confirmed email address yet. Use the link in your invitation email, then try again.',
        code: 'work.email_not_verified',
      });
    }
    const command: AcceptInvitation = {
      commandName: 'identity.accept-invitation',
      invitationId,
      platformUserId: principal.platformUserId,
      principalEmail: principal.email,
    };
    const established = currentContext();
    if (established !== undefined && !isSystemContext(established)) {
      return unwrapOrThrow(await this.dispatcher.send(command));
    }
    const tenantId = await this.boundTenantOf(principal);
    if (tenantId === undefined) throw new NotFoundException('No such invitation.');
    return this.inTenant(tenantId, principal, request, async () =>
      unwrapOrThrow(await this.dispatcher.send(command)),
    );
  }

  private async boundTenantOf(principal: PlatformPrincipal): Promise<string | undefined> {
    const organisation = principal.platformTenantId?.trim() ?? '';
    if (organisation === '') return undefined;
    const result = await this.pool.query<{ tenant_id: string | null }>(
      'select app_bound_tenant_of($1::varchar, $2::varchar) as tenant_id',
      [principal.issuer, organisation],
    );
    return result.rows[0]?.tenant_id ?? undefined;
  }

  /** The tenant context and grant scope the middleware would have set for a member. */
  private inTenant<T>(
    tenantId: string,
    principal: PlatformPrincipal,
    request: Request,
    work: () => Promise<T>,
  ): Promise<T> {
    const { usable, withheld } = withSalaryRule(
      grantsForSession(principal.permissions ?? [], {
        requirement: this.environment?.WORK_SENSITIVE_PERMISSIONS_MFA ?? 'required',
        ...(principal.mfaSatisfied === undefined ? {} : { mfaSatisfied: principal.mfaSatisfied }),
      }),
    );
    const correlationId = (request as CorrelatedRequest).correlationId;
    return runInContext(
      { tenantId, correlationId, actor: `platform:${principal.platformUserId}` },
      () => runWithGrants(usable, work, withheld),
    );
  }
}
