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
  ReadMyBalances,
  ReadMyRequest,
  ReadMyRequests,
  ReadRequestableTypes,
} from '../application/self-service-queries.js';
import type { ReadMyProfile } from '../application/self-service-people.js';
import type {
  RaiseOwnLeaveRequest,
  SubmitOwnLeaveRequest,
  CancelOwnLeaveRequest,
  WithdrawOwnLeaveRequest,
} from '../application/self-service-commands.js';

import { OwnRequestBody } from './leave.dto.js';
import { VersionedBody } from './definition.dto.js';
import { LeaveDispatcher } from './leave-dispatcher.js';
import { paging } from './search-filters.js';
import { unwrapOrThrow } from './handler-result.js';

/**
 * The employee portal's leave: one's own requests, balances, and the types one may ask for.
 *
 * **No route here accepts an employment.** Whose leave it is comes from the authenticated
 * membership, resolved on the server to its primary employment; a body or query naming one is
 * ignored by construction, because the commands below have no field to carry it. A request that is
 * not the caller's own answers 404, exactly as one in another tenant does.
 *
 * Gated by `leave.read-own` and `leave.request-own`, which the employee role holds instead of the
 * register's `leave.read` and `leave.request`.
 */
@ApiTags('self-service')
@ApiForbiddenResponse({ description: 'The caller lacks leave.read-own or leave.request-own.' })
@ApiNotFoundResponse({ description: 'No such request among the caller’s own.' })
@ApiUnprocessableEntityResponse({ description: 'A well-formed request the policy refused.' })
@Controller({ path: 'me/leave', version: '1' })
export class MyLeaveController {
  public constructor(private readonly dispatcher: LeaveDispatcher) {}

  @Get('profile')
  @ApiOperation({ summary: 'Who I am here: my employment, my line manager, my team size' })
  public async profile(): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ReadMyProfile>({ queryName: 'leave.my-profile' }),
    );
  }

  @Get('requests')
  @ApiOperation({ summary: 'My leave requests' })
  @ApiOkResponse({ description: 'A page of the caller’s own requests.' })
  public async list(@Query() query: Record<string, string>): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ReadMyRequests>({
        queryName: 'leave.my-requests',
        ...(query['state'] === undefined ? {} : { state: query['state'] }),
        ...paging(query),
      }),
    );
  }

  @Get('balances')
  @ApiOperation({ summary: 'My leave balances' })
  public async balances(): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ReadMyBalances>({ queryName: 'leave.my-balances' }),
    );
  }

  @Get('types')
  @ApiOperation({ summary: 'The published leave types I may ask for' })
  public async types(): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ReadRequestableTypes>({
        queryName: 'leave.requestable-types',
      }),
    );
  }

  @Get('requests/:leaveRequestId')
  @ApiOperation({ summary: 'One of my requests' })
  public async read(
    @Param('leaveRequestId', ParseUUIDPipe) leaveRequestId: string,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ReadMyRequest>({
        queryName: 'leave.my-request',
        leaveRequestId,
      }),
    );
  }

  @Post('requests')
  @ApiOperation({ summary: 'Raise a request for my own employment. A draft until submitted' })
  public async raise(@Body() body: OwnRequestBody): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, RaiseOwnLeaveRequest>({
        ...body,
        commandName: 'leave.raise-own-request',
      } as RaiseOwnLeaveRequest),
    );
  }

  @Post('requests/:leaveRequestId/submission')
  @ApiOperation({ summary: 'Submit my request for approval' })
  public async submit(
    @Param('leaveRequestId', ParseUUIDPipe) leaveRequestId: string,
    @Body() body: VersionedBody,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, SubmitOwnLeaveRequest>({
        commandName: 'leave.submit-own-request',
        leaveRequestId,
        expectedVersion: body.expectedVersion,
      }),
    );
  }

  @Post('requests/:leaveRequestId/cancellation')
  @ApiOperation({ summary: 'Cancel my approved leave because I came to work; the days come back' })
  public async cancel(
    @Param('leaveRequestId', ParseUUIDPipe) leaveRequestId: string,
    @Body() body: VersionedBody,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, CancelOwnLeaveRequest>({
        commandName: 'leave.cancel-own-request',
        leaveRequestId,
        expectedVersion: body.expectedVersion,
      }),
    );
  }

  @Post('requests/:leaveRequestId/withdrawal')
  @ApiOperation({ summary: 'Take back my undecided request' })
  public async withdraw(
    @Param('leaveRequestId', ParseUUIDPipe) leaveRequestId: string,
    @Body() body: VersionedBody,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, WithdrawOwnLeaveRequest>({
        commandName: 'leave.withdraw-own-request',
        leaveRequestId,
        expectedVersion: body.expectedVersion,
      }),
    );
  }
}
