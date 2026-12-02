import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import {
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';

import type {
  DecideMedicalLeaveRequest,
  ReadHrQueue,
  ReadMedicalQueue,
} from '../application/approval-steps.use-case.js';
import type { Decision } from '../domain/leave-vocabulary.js';

import { DecideBody } from './leave.dto.js';
import { LeaveDispatcher } from './leave-dispatcher.js';
import { unwrapOrThrow } from './handler-result.js';

/**
 * The two approval steps that are not the line manager's (owner decision, 2 Dec 2026).
 *
 * **The company doctor** (`leave.approve-medical`) sees the requests waiting on the doctor's step,
 * with the employee's note, and decides that step. Any other request answers 404 through this
 * door. **HR** (`leave.approve`) sees what waits on the HR step; HR decides it through the
 * register's decision, which on a stepped request is the HR step.
 *
 * The decider comes from the context, never from the body, and the domain still refuses
 * self-approval, a second decision by the same person, and a decision out of turn.
 */
@ApiTags('leave')
@ApiForbiddenResponse({ description: 'The caller lacks the permission the operation requires.' })
@ApiNotFoundResponse({ description: 'No such request waiting on this step.' })
@ApiUnprocessableEntityResponse({ description: 'A well-formed request the domain refused.' })
@Controller({ path: 'leave/approval-steps', version: '1' })
export class LeaveApprovalStepController {
  public constructor(private readonly dispatcher: LeaveDispatcher) {}

  @Get('company-doctor/requests')
  @ApiOperation({ summary: "Requests waiting on the company doctor's step, with who asked" })
  @ApiOkResponse({ description: '`{ items: [{ request, employee }] }`, earliest leave first.' })
  public async medicalQueue(): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ReadMedicalQueue>({ queryName: 'leave.medical-queue' }),
    );
  }

  @Post('company-doctor/requests/:leaveRequestId/decision')
  @ApiOperation({ summary: "Decide the company doctor's step of a request" })
  public async decideMedical(
    @Param('leaveRequestId', ParseUUIDPipe) leaveRequestId: string,
    @Body() body: DecideBody,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, DecideMedicalLeaveRequest>({
        commandName: 'leave.decide-medical-request',
        leaveRequestId,
        decision: body.decision as Decision,
        expectedVersion: body.expectedVersion,
        ...(body.comment === undefined ? {} : { comment: body.comment }),
      }),
    );
  }

  @Get('hr/requests')
  @ApiOperation({ summary: "Requests waiting on HR's step, with who asked" })
  @ApiOkResponse({ description: '`{ items: [{ request, employee }] }`, earliest leave first.' })
  public async hrQueue(): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ReadHrQueue>({ queryName: 'leave.hr-queue' }),
    );
  }
}
