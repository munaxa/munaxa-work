import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiForbiddenResponse, ApiNotFoundResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import type {
  ClearLeavePersonalDays,
  ListLeavePersonalDays,
  SetLeavePersonalDays,
  SetLeaveYearlyDays,
} from '../application/yearly-days.use-case.js';
import { ClearPersonalDaysBody, PersonalDaysBody, YearlyDaysBody } from './yearly-days.dto.js';
import { LeaveDispatcher } from './leave-dispatcher.js';
import { unwrapOrThrow } from './handler-result.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Yearly leave days (owner asks, 7 Dec 2026): the days a year by years of service and the
 * carry-over on a leave rule, and one person's own yearly days.
 */
@ApiTags('leave')
@ApiForbiddenResponse({ description: 'The caller lacks the permission the operation requires.' })
@ApiNotFoundResponse({ description: 'No such record in this tenant.' })
@Controller({ path: 'leave', version: '1' })
export class LeaveYearlyDaysController {
  public constructor(private readonly dispatcher: LeaveDispatcher) {}

  @Patch('policies/:leavePolicyId/yearly-days')
  @ApiOperation({
    summary: 'Set days a year by years of service and the carry-over. Days given stay as they are',
  })
  public async setYearlyDays(
    @Param('leavePolicyId', new ParseUUIDPipe()) leavePolicyId: string,
    @Body() body: YearlyDaysBody,
  ): Promise<unknown> {
    const { expectedVersion, bands, ...carryOver } = body;

    return unwrapOrThrow(
      await this.dispatcher.send<unknown, SetLeaveYearlyDays>({
        commandName: 'leave.set-yearly-days',
        leavePolicyId,
        expectedVersion,
        bands,
        carryOver,
      }),
    );
  }

  @Get('personal-days')
  @ApiOperation({ summary: "One person's own yearly days, by leave type" })
  public async personalDays(@Query() query: Record<string, string>): Promise<unknown> {
    const employmentId = query['employmentId'] ?? '';

    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ListLeavePersonalDays>({
        queryName: 'leave.personal-days',
        employmentId: UUID.test(employmentId)
          ? employmentId
          : '00000000-0000-0000-0000-000000000000',
      }),
    );
  }

  @Put('personal-days')
  @ApiOperation({ summary: "Set one person's own yearly days for a leave type, with a note" })
  public async setPersonalDays(@Body() body: PersonalDaysBody): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, SetLeavePersonalDays>({
        commandName: 'leave.set-personal-days',
        ...body,
      }),
    );
  }

  @Post('personal-days/clearing')
  @ApiOperation({ summary: "Go back to the rule's yearly days for one person and leave type" })
  public async clearPersonalDays(@Body() body: ClearPersonalDaysBody): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, ClearLeavePersonalDays>({
        commandName: 'leave.clear-personal-days',
        ...body,
      }),
    );
  }
}
