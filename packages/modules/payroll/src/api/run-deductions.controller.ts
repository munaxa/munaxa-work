import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiForbiddenResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import type { ListRunDeductions } from '../application/result-queries.js';

import { PayrollDispatcher } from './payroll-dispatcher.js';
import { paged } from './search-filters.js';
import { unwrapOrThrow } from './handler-result.js';

/**
 * A page of a run's results, each with its deduction lines (8 Dec 2026): one request per 200
 * people for the accountant's yearly reports instead of one per person. The handler requires
 * `payroll.read-result`, exactly as reading one result's lines does.
 */
@ApiTags('payroll')
@ApiForbiddenResponse({ description: 'The caller lacks the permission the operation requires.' })
@Controller({ path: 'payroll', version: '1' })
export class PayrollRunDeductionsController {
  public constructor(private readonly dispatcher: PayrollDispatcher) {}

  @Get('runs/:payrollRunId/deductions')
  @ApiOperation({ summary: "A page of a run's results, each with its deduction lines" })
  @ApiOkResponse({ description: 'Paginated and bounded, like the results it pages.' })
  public async runDeductions(
    @Param('payrollRunId', ParseUUIDPipe) payrollRunId: string,
    @Query() query: Record<string, string>,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ListRunDeductions>({
        queryName: 'payroll.run-deductions',
        payrollRunId,
        ...paged(query),
      }),
    );
  }
}
