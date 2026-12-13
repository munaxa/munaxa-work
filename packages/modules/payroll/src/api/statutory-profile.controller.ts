import { Body, Controller, Get, Param, ParseUUIDPipe, Put, Query } from '@nestjs/common';
import {
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import type {
  ReadStatutoryProfile,
  ReadStatutoryProfileCoverage,
  RecordStatutoryProfileCommand,
} from '../application/statutory-profile.use-case.js';

import { RecordStatutoryProfileBody } from './payroll.dto.js';
import { PayrollDispatcher } from './payroll-dispatcher.js';
import { unwrapOrThrow } from './handler-result.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

/** A comma list of ids; anything that is not one is dropped rather than passed on. */
const uuidsOf = (list: string | undefined): readonly string[] =>
  (list ?? '').split(',').filter((one) => UUID.test(one));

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

  /** Declared before the per-employment route; answers ids only (owner Home, 13 Dec 2026). */
  @Get('statutory-profiles/:countryCode/coverage')
  @ApiOperation({ summary: 'Which of up to 200 employments have a statutory profile recorded' })
  @ApiOkResponse({ description: '`{ withProfile: [employmentId] }`, ids only, no profile facts.' })
  public async coverage(
    @Param('countryCode') countryCode: string,
    @Query('employmentIds') employmentIds: string | undefined,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ReadStatutoryProfileCoverage>({
        queryName: 'payroll.statutory-profile-coverage',
        countryCode,
        employmentIds: uuidsOf(employmentIds),
      }),
    );
  }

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
