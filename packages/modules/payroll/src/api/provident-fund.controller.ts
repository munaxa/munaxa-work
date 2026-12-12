import { Body, Controller, Get, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import { ApiForbiddenResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import type {
  ReadProvidentFund,
  RecordProvidentFund,
  RecordProvidentMember,
} from '../application/provident-fund.use-case.js';

import { RecordProvidentFundBody, RecordProvidentMemberBody } from './provident-fund.dto.js';
import { PayrollDispatcher } from './payroll-dispatcher.js';
import { unwrapOrThrow } from './handler-result.js';

/**
 * The company provident fund (ADR-0100): its terms and who is in it. Reading and recording both
 * need `payroll.manage`; every save is a new version, so earlier terms stay on record.
 */
@ApiTags('payroll')
@ApiForbiddenResponse({ description: 'The caller lacks the permission the operation requires.' })
@Controller({ path: 'payroll', version: '1' })
export class PayrollProvidentFundController {
  public constructor(private readonly dispatcher: PayrollDispatcher) {}

  @Get('provident-fund')
  @ApiOperation({ summary: 'The company provident fund: its terms, newest first, and its members' })
  @ApiOkResponse({ description: 'Empty terms until the fund is set up.' })
  public async read(): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ReadProvidentFund>({
        queryName: 'payroll.provident-fund',
      }),
    );
  }

  @Put('provident-fund')
  @ApiOperation({ summary: 'Set the provident fund’s terms from a date (a new version)' })
  public async record(@Body() body: RecordProvidentFundBody): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, RecordProvidentFund>({
        commandName: 'payroll.record-provident-fund',
        employeeBasisPoints: body.employeeBasisPoints,
        employerBasisPoints: body.employerBasisPoints,
        base: body.base,
        effectiveFrom: body.effectiveFrom,
        ...(body.expectedVersion === undefined ? {} : { expectedVersion: body.expectedVersion }),
      }),
    );
  }

  @Put('employments/:employmentId/provident-fund')
  @ApiOperation({ summary: 'Add an employee to the provident fund, or record that they left it' })
  public async member(
    @Param('employmentId', ParseUUIDPipe) employmentId: string,
    @Body() body: RecordProvidentMemberBody,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, RecordProvidentMember>({
        commandName: 'payroll.record-provident-member',
        employmentId,
        joinedOn: body.joinedOn,
        ...(body.leftOn === undefined ? {} : { leftOn: body.leftOn }),
        ...(body.expectedVersion === undefined ? {} : { expectedVersion: body.expectedVersion }),
      }),
    );
  }
}
