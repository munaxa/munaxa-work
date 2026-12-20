import { Body, Controller, Param, ParseUUIDPipe, Patch } from '@nestjs/common';
import { ApiForbiddenResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import type { AmendPayrollGroupCommand } from '../application/group.use-case.js';

import {
  AmendGroupAccountsBody,
  AmendGroupExtraSalariesBody,
  AmendGroupNameBody,
  AmendGroupOvertimeBody,
} from './group-accounts.dto.js';
import { PayrollDispatcher } from './payroll-dispatcher.js';
import { unwrapOrThrow } from './handler-result.js';

/**
 * A pay group's account codes for the payroll journal, and the pay its overtime is priced from
 * (8 Dec 2026).
 *
 * The codes are the company's own; the accountant sets them once so a finalized run's journal can be
 * posted as it is. The handler requires `payroll.manage`, exactly as defining the group does.
 */
@ApiTags('payroll')
@ApiForbiddenResponse({ description: 'The caller lacks the permission the operation requires.' })
@Controller({ path: 'payroll', version: '1' })
export class PayrollGroupAccountsController {
  public constructor(private readonly dispatcher: PayrollDispatcher) {}

  @Patch('groups/:payrollGroupId/name')
  @ApiOperation({ summary: 'Rename a pay group, in both languages' })
  public async amendGroupName(
    @Param('payrollGroupId', ParseUUIDPipe) payrollGroupId: string,
    @Body() body: AmendGroupNameBody,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, AmendPayrollGroupCommand>({
        commandName: 'payroll.amend-group',
        payrollGroupId,
        expectedVersion: body.expectedVersion,
        name: { en: body.name.en.trim(), ar: body.name.ar.trim() },
      }),
    );
  }

  @Patch('groups/:payrollGroupId/accounts')
  @ApiOperation({ summary: "Change a pay group's account codes for the payroll journal" })
  public async amendGroupAccounts(
    @Param('payrollGroupId', ParseUUIDPipe) payrollGroupId: string,
    @Body() body: AmendGroupAccountsBody,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, AmendPayrollGroupCommand>({
        commandName: 'payroll.amend-group',
        payrollGroupId,
        ...body,
      }),
    );
  }

  @Patch('groups/:payrollGroupId/overtime')
  @ApiOperation({ summary: 'Choose which pay an overtime hour is priced from' })
  public async amendGroupOvertime(
    @Param('payrollGroupId', ParseUUIDPipe) payrollGroupId: string,
    @Body() body: AmendGroupOvertimeBody,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, AmendPayrollGroupCommand>({
        commandName: 'payroll.amend-group',
        payrollGroupId,
        expectedVersion: body.expectedVersion,
        overtimeBase: body.overtimeBase,
      }),
    );
  }

  @Patch('groups/:payrollGroupId/extra-salaries')
  @ApiOperation({
    summary: 'Set how many extra monthly salaries (13th, 14th) the company pays a year',
  })
  public async amendGroupExtraSalaries(
    @Param('payrollGroupId', ParseUUIDPipe) payrollGroupId: string,
    @Body() body: AmendGroupExtraSalariesBody,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, AmendPayrollGroupCommand>({
        commandName: 'payroll.amend-group',
        payrollGroupId,
        expectedVersion: body.expectedVersion,
        extraSalariesPerYear: body.extraSalariesPerYear,
      }),
    );
  }
}
