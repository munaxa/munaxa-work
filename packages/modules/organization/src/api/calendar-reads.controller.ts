import { Controller, Get, Query } from '@nestjs/common';
import { ApiForbiddenResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import type { ListCalendars } from '../application/calendar-list-query.js';
import type { ReadWorkingCalendar } from '../application/working-calendar-query.js';
import { OrganizationDispatcher } from './organization-dispatcher.js';
import { unwrapOrThrow } from './handler-result.js';

/**
 * Reading organization calendars: which exist, and what a range of dates is under the one that
 * applies. Both behind `organization.calendar.read`; the company set-up screen uses them to show
 * whether a working week is set and which public holidays are coming.
 */
@ApiTags('organization')
@ApiForbiddenResponse({ description: 'The caller lacks the permission the operation requires.' })
@Controller({ path: 'organization', version: '1' })
export class CalendarReadsController {
  public constructor(private readonly dispatcher: OrganizationDispatcher) {}

  @Get('calendars')
  @ApiOperation({ summary: 'Every organization calendar, with its working week' })
  @ApiOkResponse({ description: 'The calendars, by code.' })
  public async list(): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask({
        queryName: 'organization.list-calendars',
      } satisfies ListCalendars),
    );
  }

  @Get('working-calendar')
  @ApiOperation({
    summary: 'The working week and holidays in force for a unit (or tenant-wide), date by date',
  })
  @ApiOkResponse({ description: 'The calendar that applies, and each date in the range.' })
  public async workingCalendar(
    @Query('from') from: string,
    @Query('to') to: string,
    @Query('unitId') unitId?: string,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask({
        queryName: 'organization.working-calendar',
        from,
        to,
        ...(unitId === undefined || unitId === '' ? {} : { unitId }),
      } satisfies ReadWorkingCalendar),
    );
  }
}
