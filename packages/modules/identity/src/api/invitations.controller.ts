import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import {
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { PagedResult } from '@work/kernel';

import type { InvitationView } from '../contracts/views.js';
import type { ListInvitations } from '../application/identity-queries.js';
import type { InviteMember, RevokeInvitation } from '../application/invite-member.use-case.js';

import { InviteMemberBody, PageQuery, ReasonedChangeBody } from './identity.dto.js';
import { IdentityDispatcher } from './identity-dispatcher.js';
import { unwrapOrThrow } from './handler-result.js';

const DEFAULT_PAGE_SIZE = 25;

@ApiTags('identity')
@ApiForbiddenResponse({ description: 'The caller lacks the permission the operation requires.' })
// Accepting one (`POST …/:invitationId/acceptance`) is in the API's own
// `InvitationAcceptanceController`: the person accepting is not a member yet, so it runs before any
// tenant is resolved and finds the tenant from the token's organisation (walkthrough C-1).
@Controller({ path: 'identity/invitations', version: '1' })
export class InvitationsController {
  public constructor(private readonly dispatcher: IdentityDispatcher) {}

  @Get()
  @ApiOperation({ summary: 'Invitations this tenant has issued' })
  @ApiOkResponse({ description: 'A page of invitations.' })
  public async list(@Query() query: PageQuery): Promise<PagedResult<InvitationView>> {
    return unwrapOrThrow(
      await this.dispatcher.ask<PagedResult<InvitationView>, ListInvitations>({
        queryName: 'identity.list-invitations',
        page: query.page ?? 1,
        pageSize: query.pageSize ?? DEFAULT_PAGE_SIZE,
        ...(query.status === undefined ? {} : { status: query.status }),
      } satisfies ListInvitations),
    );
  }

  @Post()
  @ApiOperation({ summary: 'Invite somebody to join this tenant' })
  @ApiOkResponse({ description: 'The invitation, and when it lapses.' })
  @ApiUnprocessableEntityResponse({
    description: 'An invitation for this address is already open.',
  })
  public async invite(@Body() body: InviteMemberBody): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send({
        commandName: 'identity.invite-member',
        email: body.email,
        ...(body.portals === undefined ? {} : { portals: body.portals }),
      } satisfies InviteMember),
    );
  }

  @Delete(':invitationId')
  @ApiOperation({ summary: 'Withdraw an invitation that has not been accepted' })
  @ApiOkResponse({ description: 'The withdrawn invitation.' })
  public async revoke(
    @Param('invitationId', ParseUUIDPipe) invitationId: string,
    @Body() body: ReasonedChangeBody,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send({
        commandName: 'identity.revoke-invitation',
        invitationId,
        reason: body.reason,
        expectedVersion: body.expectedVersion,
      } satisfies RevokeInvitation),
    );
  }
}
