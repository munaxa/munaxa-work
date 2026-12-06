import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import type { ReadMyAttendance, RecordMyPunch } from '../application/self-service.use-case.js';

import { AttendanceDispatcher } from './attendance-dispatcher.js';
import { CIVIL_DATE_PATTERN } from './attendance.dto.js';
import { unwrapOrThrow } from './handler-result.js';
import { OwnPunchBody } from './my-attendance.dto.js';

/**
 * An employee's own attendance, for the Munaxa Work mobile app.
 *
 * **No route here accepts an employment.** Whose time it is comes from the authenticated
 * membership, resolved on the server to its primary employment. `GET` is gated by
 * `attendance.read-own` and `POST events` by `attendance.event.record-own`, which the employee role
 * holds instead of `attendance.read` and `attendance.event.record`.
 */
@ApiTags('self-service')
@ApiForbiddenResponse({ description: 'The caller lacks the own-attendance permission.' })
@Controller({ path: 'me/attendance', version: '1' })
export class MyAttendanceController {
  public constructor(private readonly dispatcher: AttendanceDispatcher) {}

  @Get()
  @ApiOperation({ summary: 'My days (at most a month) and my punches since yesterday' })
  @ApiOkResponse({ description: 'Never device evidence or coordinates.' })
  public async read(@Query() query: Record<string, string>): Promise<unknown> {
    const fromDate = civilDate(query['from']);
    const toDate = civilDate(query['to']);

    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ReadMyAttendance>({
        queryName: 'attendance.my-attendance',
        ...(fromDate === undefined ? {} : { fromDate }),
        ...(toDate === undefined ? {} : { toDate }),
      }),
    );
  }

  @Post('events')
  @HttpCode(200)
  @ApiOperation({ summary: 'Clock in or out. Safe to send twice with the same clientKey' })
  @ApiOkResponse({ description: '`alreadyRecorded` says whether this call created the punch.' })
  @ApiConflictResponse({ description: 'No employment is linked to this sign-in, or it has ended.' })
  public async punch(@Body() body: OwnPunchBody): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, RecordMyPunch>({
        commandName: 'attendance.record-own-punch',
        kind: body.kind,
        ...(body.purpose === undefined ? {} : { purpose: body.purpose }),
        clientKey: body.clientKey,
        ...(body.reportedAt === undefined ? {} : { reportedAt: body.reportedAt }),
        ...(body.capturedOffline === undefined ? {} : { capturedOffline: body.capturedOffline }),
        ...(body.location === undefined
          ? {}
          : {
              location: {
                latitude: body.location.latitude,
                longitude: body.location.longitude,
                ...(body.location.accuracyMetres === undefined
                  ? {}
                  : { accuracyMetres: body.location.accuracyMetres }),
              },
            }),
      }),
    );
  }
}

const civilDate = (value: string | undefined): string | undefined =>
  value !== undefined && CIVIL_DATE_PATTERN.test(value) && !Number.isNaN(Date.parse(value))
    ? value
    : undefined;
