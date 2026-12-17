import { Body, Controller, Get, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import { ApiForbiddenResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import type { ListResultChecks, MarkResultChecked } from '../application/result-check.use-case.js';

import { PayrollDispatcher } from './payroll-dispatcher.js';
import { ResultCheckBody } from './payroll.dto.js';
import { unwrapOrThrow } from './handler-result.js';

/**
 * HR's "checked" tick on a pay run's employees (owner, 17 Dec 2026). Both routes sit behind
 * `payroll.read-result`, the permission that shows the pay being checked. The tick changes no
 * money.
 */
@ApiTags('payroll')
@ApiForbiddenResponse({ description: 'The caller lacks the permission the operation requires.' })
@Controller({ path: 'payroll', version: '1' })
export class PayrollResultCheckController {
  public constructor(private readonly dispatcher: PayrollDispatcher) {}

  @Get('runs/:payrollRunId/checks')
  @ApiOperation({ summary: "Which of a run's results HR has marked as checked, by whom and when" })
  public async checks(
    @Param('payrollRunId', ParseUUIDPipe) payrollRunId: string,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ListResultChecks>({
        queryName: 'payroll.result-checks',
        payrollRunId,
      }),
    );
  }

  @Put('results/:payrollResultId/check')
  @ApiOperation({ summary: 'Tick one result as checked, or take the tick off. Changes no money.' })
  public async check(
    @Param('payrollResultId', ParseUUIDPipe) payrollResultId: string,
    @Body() body: ResultCheckBody,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, MarkResultChecked>({
        commandName: 'payroll.mark-result-checked',
        payrollResultId,
        checked: body.checked,
      }),
    );
  }
}
