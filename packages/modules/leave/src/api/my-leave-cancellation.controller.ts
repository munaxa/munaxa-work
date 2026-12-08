import { Body, Controller, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import {
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';

import type { CancelOwnLeaveRequest } from '../application/self-service-commands.js';

import { VersionedBody } from './definition.dto.js';
import { LeaveDispatcher } from './leave-dispatcher.js';
import { unwrapOrThrow } from './handler-result.js';

/**
 * An employee cancels their own approved leave because they came to work after all (owner, 8 Dec
 * 2026). Whose leave it is comes from the authenticated membership, as on every `me/leave` route;
 * the days go back to the balance. Leave already under way or ended is HR's to cancel.
 */
@ApiTags('self-service')
@ApiForbiddenResponse({ description: 'The caller lacks leave.request-own.' })
@ApiNotFoundResponse({ description: 'No such request among the caller’s own.' })
@ApiUnprocessableEntityResponse({ description: 'Not approved, or the leave has already started.' })
@Controller({ path: 'me/leave', version: '1' })
export class MyLeaveCancellationController {
  public constructor(private readonly dispatcher: LeaveDispatcher) {}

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
}
