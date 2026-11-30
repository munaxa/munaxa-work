import { Body, Controller, Get, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import {
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import type {
  ReadStatutoryProfile,
  RecordStatutoryProfileCommand,
} from '../application/statutory-profile.use-case.js';

import { RecordStatutoryProfileBody } from './payroll.dto.js';
import { PayrollDispatcher } from './payroll-dispatcher.js';
import { unwrapOrThrow } from './handler-result.js';

/**
 * An employee's statutory profile: the facts a country pack reads to work out what is withheld.
 *
 * Reading needs `payroll.read-result` and writing needs `payroll.manage`; the handlers declare
 * both and the kernel's pipeline enforces them. Every write is a new version, so a run already
 * calculated keeps explaining itself from the version it used.
 */
@ApiTags('payroll')
@ApiForbiddenResponse({ description: 'The caller lacks the permission the operation requires.' })
@Controller({ path: 'payroll', version: '1' })
export class PayrollStatutoryProfileController {
  public constructor(private readonly dispatcher: PayrollDispatcher) {}

  @Get('employments/:employmentId/statutory-profiles/:countryCode')
  @ApiOperation({ summary: 'An employee’s current statutory profile for one country' })
  @ApiOkResponse({ description: 'The latest version, with who recorded it and when.' })
  @ApiNotFoundResponse({ description: 'Nothing recorded: the country pack’s default applies.' })
  public async read(
    @Param('employmentId', ParseUUIDPipe) employmentId: string,
    @Param('countryCode') countryCode: string,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ReadStatutoryProfile>({
        queryName: 'payroll.statutory-profile',
        employmentId,
        countryCode,
      }),
    );
  }

  @Put('employments/:employmentId/statutory-profiles/:countryCode')
  @ApiOperation({ summary: 'Record a new version of an employee’s statutory profile' })
  public async record(
    @Param('employmentId', ParseUUIDPipe) employmentId: string,
    @Param('countryCode') countryCode: string,
    @Body() body: RecordStatutoryProfileBody,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, RecordStatutoryProfileCommand>({
        commandName: 'payroll.record-statutory-profile',
        employmentId,
        countryCode,
        profile: body.profile,
        ...(body.expectedVersion === undefined ? {} : { expectedVersion: body.expectedVersion }),
      }),
    );
  }
}
