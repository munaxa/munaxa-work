import { Body, Controller, Get, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import {
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import type { ReadBankAccount, RecordBankAccount } from '../application/bank-account.use-case.js';

import { RecordBankAccountBody } from './bank-account.dto.js';
import { PayrollDispatcher } from './payroll-dispatcher.js';
import { unwrapOrThrow } from './handler-result.js';

/**
 * An employee's bank account for the salary transfer list (ADR-0096). Reading and recording both
 * need `payroll.manage`; every save is a new version, so earlier accounts stay on record.
 */
@ApiTags('payroll')
@ApiForbiddenResponse({ description: 'The caller lacks the permission the operation requires.' })
@Controller({ path: 'payroll', version: '1' })
export class PayrollBankAccountController {
  public constructor(private readonly dispatcher: PayrollDispatcher) {}

  @Get('employments/:employmentId/bank-account')
  @ApiOperation({ summary: 'An employee’s bank account for salary transfers, with earlier ones' })
  @ApiOkResponse({ description: 'The current account, who recorded it and when.' })
  @ApiNotFoundResponse({ description: 'No account recorded.' })
  public async read(@Param('employmentId', ParseUUIDPipe) employmentId: string): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ReadBankAccount>({
        queryName: 'payroll.bank-account',
        employmentId,
      }),
    );
  }

  @Put('employments/:employmentId/bank-account')
  @ApiOperation({ summary: 'Record an employee’s bank account (a new version)' })
  public async record(
    @Param('employmentId', ParseUUIDPipe) employmentId: string,
    @Body() body: RecordBankAccountBody,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, RecordBankAccount>({
        commandName: 'payroll.record-bank-account',
        employmentId,
        iban: body.iban,
        accountHolder: body.accountHolder,
        ...(body.bankName === undefined ? {} : { bankName: body.bankName }),
        ...(body.branchName === undefined ? {} : { branchName: body.branchName }),
        ...(body.accountNumber === undefined ? {} : { accountNumber: body.accountNumber }),
        ...(body.expectedVersion === undefined ? {} : { expectedVersion: body.expectedVersion }),
      }),
    );
  }
}
