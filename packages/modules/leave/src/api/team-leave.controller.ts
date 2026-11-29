import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import {
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';

import type {
  ReadTeamRequest,
  ReadTeamRequests,
  ReadTeamTypes,
} from '../application/self-service-queries.js';
import type { ReadTeamMembers } from '../application/self-service-people.js';
import type { DecideTeamLeaveRequest } from '../application/self-service-commands.js';
import type { Decision } from '../domain/leave-vocabulary.js';

import { DecideBody } from './leave.dto.js';
import { LeaveDispatcher } from './leave-dispatcher.js';
import { unwrapOrThrow } from './handler-result.js';

/**
 * The manager portal's leave: the requests of the people who report to the caller, and the
 * decision on them.
 *
 * **"My team" is the caller's direct reports today**, resolved on the server from their primary
 * employment and Employment's primary reporting line. A request from anybody else — a colleague,
 * the manager's own manager, the manager themself — answers 404, so the route cannot be used to
 * learn who else is on leave. Gated by `leave.read-team` and `leave.approve-team`; the tenant-wide
 * `leave.read` and `leave.approve` stay with HR, on the register.
 *
 * The decider comes from the context, never from the body, and the domain still refuses
 * self-approval and a second decision by the same approver.
 */
@ApiTags('self-service')
@ApiForbiddenResponse({ description: 'The caller lacks leave.read-team or leave.approve-team.' })
@ApiNotFoundResponse({ description: 'No such request among the caller’s direct reports.' })
@ApiUnprocessableEntityResponse({ description: 'A well-formed request the domain refused.' })
@Controller({ path: 'my-team/leave', version: '1' })
export class TeamLeaveController {
  public constructor(private readonly dispatcher: LeaveDispatcher) {}

  @Get('members')
  @ApiOperation({ summary: 'My direct reports, by name and employment number' })
  public async members(): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ReadTeamMembers>({ queryName: 'leave.team-members' }),
    );
  }

  @Get('types')
  @ApiOperation({ summary: 'The published leave types, to name a team request by its type' })
  public async types(): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ReadTeamTypes>({ queryName: 'leave.team-types' }),
    );
  }

  @Get('requests')
  @ApiOperation({ summary: 'My direct reports’ leave requests. No justification text' })
  @ApiOkResponse({ description: 'Requests, earliest start first.' })
  public async list(@Query() query: Record<string, string>): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ReadTeamRequests>({
        queryName: 'leave.team-requests',
        ...(query['state'] === undefined ? {} : { state: query['state'] }),
      }),
    );
  }

  @Get('requests/:leaveRequestId')
  @ApiOperation({ summary: 'One direct report’s request, with its approval chain' })
  public async read(
    @Param('leaveRequestId', ParseUUIDPipe) leaveRequestId: string,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ReadTeamRequest>({
        queryName: 'leave.team-request',
        leaveRequestId,
      }),
    );
  }

  @Post('requests/:leaveRequestId/decision')
  @ApiOperation({ summary: 'Approve or reject a direct report’s request' })
  public async decide(
    @Param('leaveRequestId', ParseUUIDPipe) leaveRequestId: string,
    @Body() body: DecideBody,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, DecideTeamLeaveRequest>({
        commandName: 'leave.decide-team-request',
        leaveRequestId,
        decision: body.decision as Decision,
        expectedVersion: body.expectedVersion,
        ...(body.comment === undefined ? {} : { comment: body.comment }),
      }),
    );
  }
}
