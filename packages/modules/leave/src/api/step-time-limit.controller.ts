import { Body, Controller, Get, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import {
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import { IsInt, Max, Min, ValidateIf } from 'class-validator';

import {
  MAX_STEP_TIME_LIMIT_HOURS,
  type ListStepTimeLimits,
  type SetStepTimeLimit,
  type StepTimeLimitSubject,
} from '../application/step-time-limits.js';

import { LeaveDispatcher } from './leave-dispatcher.js';
import { unwrapOrThrow } from './handler-result.js';

export class StepTimeLimitBody {
  @ApiProperty({
    description: 'Whole hours each step should take, 1 to 8760; null removes the limit.',
    nullable: true,
    type: Number,
  })
  @ValidateIf((_body: unknown, value: unknown) => value !== null)
  @IsInt()
  @Min(1)
  @Max(MAX_STEP_TIME_LIMIT_HOURS)
  public readonly hours!: number | null;
}

/**
 * Each approval flow's step time limit (owner, 13 Dec 2026). A target shown in Approvals, never a
 * deadline: nothing moves when it passes.
 */
@ApiTags('leave')
@ApiForbiddenResponse({ description: 'The caller lacks the permission the operation requires.' })
@ApiNotFoundResponse({ description: 'No such leave type or claim type.' })
@Controller({ path: 'leave/step-time-limits', version: '1' })
export class LeaveStepTimeLimitController {
  public constructor(private readonly dispatcher: LeaveDispatcher) {}

  @Get()
  @ApiOperation({ summary: 'Every flow’s step time limit, in hours' })
  public async list(): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ListStepTimeLimits>({
        queryName: 'leave.step-time-limits',
      }),
    );
  }

  @Put(':subjectKind/:subjectId')
  @ApiOperation({ summary: 'Set or remove one leave type’s or claim type’s step time limit' })
  public async set(
    // Checked against the two kinds by the command's own validation (anything else is a 400).
    @Param('subjectKind') subjectKind: string,
    @Param('subjectId', ParseUUIDPipe) subjectId: string,
    @Body() body: StepTimeLimitBody,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, SetStepTimeLimit>({
        commandName: 'leave.set-step-time-limit',
        subjectKind: subjectKind as StepTimeLimitSubject,
        subjectId,
        hours: body.hours,
      }),
    );
  }
}
