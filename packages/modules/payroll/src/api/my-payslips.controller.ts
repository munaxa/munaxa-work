import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import {
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import type { ReadMyBankAccount } from '../application/bank-account.use-case.js';
import type { ReadMyPayslip, ReadMyPayslips } from '../application/self-service-queries.js';

import { PayrollDispatcher } from './payroll-dispatcher.js';
import { unwrapOrThrow } from './handler-result.js';

/**
 * The employee portal's payslips: one's own, finalized, and nobody else's.
 *
 * **No route here accepts an employment.** Whose payslips they are comes from the authenticated
 * membership, resolved on the server to its primary employment. A payslip that is not the caller's
 * own, or not yet finalized, answers 404, exactly as one in another tenant does.
 *
 * Gated by `payroll.read-own`, which the employee role holds instead of `payroll.read-result`. Each
 * statutory line explains itself (`detail.statutory`), so an employee can see how their Social
 * Security and income tax were worked out.
 */
@ApiTags('self-service')
@ApiForbiddenResponse({ description: 'The caller lacks payroll.read-own.' })
@ApiNotFoundResponse({ description: 'No such finalized payslip among the caller’s own.' })
@Controller({ path: 'me/payroll', version: '1' })
export class MyPayslipsController {
  public constructor(private readonly dispatcher: PayrollDispatcher) {}

  @Get('payslips')
  @ApiOperation({ summary: 'My finalized payslips, most recent first' })
  @ApiOkResponse({ description: 'At most sixty. Every amount is an exact decimal string.' })
  public async list(): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ReadMyPayslips>({ queryName: 'payroll.my-payslips' }),
    );
  }

  @Get('payslips/:payrollResultId')
  @ApiOperation({ summary: 'One of my payslips, every line with how it was worked out' })
  public async read(
    @Param('payrollResultId', ParseUUIDPipe) payrollResultId: string,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ReadMyPayslip>({
        queryName: 'payroll.my-payslip',
        payrollResultId,
      }),
    );
  }

  @Get('bank-account')
  @ApiOperation({ summary: 'My bank account for salary transfers, as HR recorded it (read only)' })
  @ApiOkResponse({ description: '`recorded: false` when HR has recorded none.' })
  public async bankAccount(): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ReadMyBankAccount>({
        queryName: 'payroll.my-bank-account',
      }),
    );
  }
}
