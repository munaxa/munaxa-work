import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiForbiddenResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import type { CancelLoan, RecordLoan } from '../application/loan.use-case.js';
import type { ListLoans, ReadLoan, ReadMyLoans } from '../application/loans-queries.js';

import { CancelLoanBody, RecordLoanBody } from './loans.dto.js';
import { LoansDispatcher } from './loans-dispatcher.js';
import { unwrapOrThrow } from './handler-result.js';

/**
 * Loans and salary advances (owner, 8 Dec 2026): HR records them (`loans.loan.manage`) and reads
 * them with their balance and schedule (`loans.loan.read`).
 */
@ApiTags('loans')
@ApiForbiddenResponse({ description: 'The caller lacks the permission the operation requires.' })
@Controller({ path: 'loans', version: '1' })
export class LoansController {
  public constructor(private readonly dispatcher: LoansDispatcher) {}

  @Get()
  @ApiOperation({ summary: 'Loans and advances, newest first, with what is repaid and owed' })
  public async list(
    @Query('employmentId') employmentId?: string,
    @Query('state') state?: string,
    @Query('page') page?: string,
    @Query('size') size?: string,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ListLoans>({
        queryName: 'loans.list-loans',
        ...(employmentId === undefined ? {} : { employmentId }),
        ...(state === undefined ? {} : { state }),
        ...(page === undefined ? {} : { page: Number(page) }),
        ...(size === undefined ? {} : { size: Number(size) }),
      }),
    );
  }

  @Post()
  @ApiOperation({ summary: 'Record a loan or salary advance, repaid in monthly instalments' })
  public async record(@Body() body: RecordLoanBody): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, RecordLoan>({
        commandName: 'loans.record-loan',
        employmentId: body.employmentId,
        kind: body.kind,
        currencyCode: body.currencyCode,
        amount: body.amount,
        instalmentCount: body.instalmentCount,
        firstPeriod: body.firstPeriod,
        ...(body.note === undefined ? {} : { note: body.note }),
      }),
    );
  }

  @Get(':loanId')
  @ApiOperation({ summary: 'One loan: repayments taken and the months still to come' })
  public async read(@Param('loanId', ParseUUIDPipe) loanId: string): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ReadLoan>({ queryName: 'loans.read-loan', loanId }),
    );
  }

  @Post(':loanId/cancel')
  @ApiOperation({ summary: 'Cancel a loan recorded by mistake, before anything was repaid' })
  public async cancel(
    @Param('loanId', ParseUUIDPipe) loanId: string,
    @Body() body: CancelLoanBody,
  ): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.send<unknown, CancelLoan>({
        commandName: 'loans.cancel-loan',
        loanId,
        reason: body.reason,
        expectedVersion: body.expectedVersion,
      }),
    );
  }
}

/** The employee's own loans, from the verified membership; nobody else's (`loans.loan.read-own`). */
@ApiTags('self-service')
@ApiForbiddenResponse({ description: 'The caller lacks loans.loan.read-own.' })
@Controller({ path: 'me/loans', version: '1' })
export class MyLoansController {
  public constructor(private readonly dispatcher: LoansDispatcher) {}

  @Get()
  @ApiOperation({ summary: 'My loans and advances: what I owe and when it clears' })
  public async mine(): Promise<unknown> {
    return unwrapOrThrow(
      await this.dispatcher.ask<unknown, ReadMyLoans>({ queryName: 'loans.my-loans' }),
    );
  }
}
