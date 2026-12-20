import { Body, Controller, Param, ParseUUIDPipe, Patch } from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import type {
  ChangeScheduleCommand,
  ChangeShiftCommand,
} from '../application/definition-change.use-case.js';

import { ChangeScheduleBody, ChangeShiftBody } from './definition-change.dto.js';
import { AttendanceDispatcher } from './attendance-dispatcher.js';
import { unwrapOrThrow } from './handler-result.js';

/**
 * "Change" on a shift or a rota (owner test 20 Dec 2026). A published one is never edited in
 * place: each change makes the next version, in force from a date, and moves over everything that
 * used the old one (see `definition-change.use-case.ts`).
 */
@ApiTags('attendance')
@ApiForbiddenResponse({ description: 'The caller lacks the permission the operation requires.' })
@ApiNotFoundResponse({ description: 'No such shift or rota in this tenant.' })
@ApiConflictResponse({ description: 'Not published, changed meanwhile, or the days do not fit.' })
@Controller({ path: 'attendance', version: '1' })
export class AttendanceDefinitionChangeController {
  public constructor(private readonly dispatcher: AttendanceDispatcher) {}

  @Patch('shifts/:shiftId')
  @ApiOperation({
    summary: 'Change a shift from a date: a new version, with everything that used it moved over',
  })
  public async changeShift(
    @Param('shiftId', ParseUUIDPipe) shiftId: string,
    @Body() body: ChangeShiftBody,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, ChangeShiftCommand>({
        commandName: 'attendance.change-shift',
        shiftId,
        expectedVersion: body.expectedVersion,
        effectiveFrom: body.effectiveFrom,
        name: { en: body.name.en, ar: body.name.ar },
        kind: body.kind,
        startLocal: body.startLocal,
        endLocal: body.endLocal,
        ...(body.graceInMinutes === undefined ? {} : { graceInMinutes: body.graceInMinutes }),
        ...(body.graceOutMinutes === undefined ? {} : { graceOutMinutes: body.graceOutMinutes }),
        ...(body.breakStartLocal === undefined || body.breakEndLocal === undefined
          ? {}
          : { breakStartLocal: body.breakStartLocal, breakEndLocal: body.breakEndLocal }),
      }),
    );
  }

  @Patch('schedules/:scheduleId')
  @ApiOperation({ summary: 'Change a rota from a date: a new version, its people moved over' })
  public async changeSchedule(
    @Param('scheduleId', ParseUUIDPipe) scheduleId: string,
    @Body() body: ChangeScheduleBody,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, ChangeScheduleCommand>({
        commandName: 'attendance.change-schedule',
        scheduleId,
        expectedVersion: body.expectedVersion,
        effectiveFrom: body.effectiveFrom,
        name: { en: body.name.en, ar: body.name.ar },
        placements: body.placements.map((placement) => ({
          cyclePosition: placement.cyclePosition,
          shiftId: placement.shiftId,
        })),
      }),
    );
  }
}
