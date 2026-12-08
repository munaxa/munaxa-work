import {
  currentMembershipId,
  runWithServiceGrant,
  type HandlerFailure,
  type Query,
  type Result,
} from '@work/kernel';
import { EmploymentPermissions } from '@work/employment';
import type { EmploymentLinkView } from '@work/identity';
import type {
  EmploymentDirectoryPort,
  LoansAudiencePort,
  Repayment,
  RepaymentSourcePort,
} from '@work/loans';
import {
  MAX_LOANS_PER_ASK,
  PayrollPermissions,
  type LoanRepaymentView,
  type ReadLoanRepayments,
} from '@work/payroll';

import type { Asking } from '../payroll/asking.js';

/**
 * Loans' three reads of other modules, each under a bounded service grant (ADR-0043): whether an
 * employment exists (Employment), what Payroll took for a loan (Payroll), and who "me" is
 * (Identity). None writes anything.
 */

const asking = <TResult, TQuery extends Query>(
  dispatcher: Asking,
  query: TQuery,
): Promise<Result<TResult, HandlerFailure>> => dispatcher.ask<TResult>(query);

interface ReadEmploymentQuery extends Query {
  readonly queryName: 'employment.read-employment';
  readonly employmentId: string;
}

/** Whether the employment a loan is recorded for exists in this tenant. A boolean, nothing more. */
export class LoansEmploymentDirectory implements EmploymentDirectoryPort {
  public constructor(private readonly dispatcher: Asking) {}

  public async exists(employmentId: string): Promise<boolean> {
    const found = await runWithServiceGrant(
      {
        module: 'loans',
        operation: 'loans.record-loan',
        permits: [EmploymentPermissions.employmentRead],
        reason: 'Confirming that the employment a loan is recorded for exists',
      },
      () =>
        asking<unknown, ReadEmploymentQuery>(this.dispatcher, {
          queryName: 'employment.read-employment',
          employmentId,
        }),
    );
    return found.ok;
  }
}

/**
 * What Payroll took for these loans in finalized, unreversed runs: the only record of a repayment
 * (AD-005). `payroll.read-result` is held for this one ask; the answer is loan lines only.
 * `undefined` when Payroll could not be asked, so a balance is never shown as zero by mistake.
 */
export class LoansRepaymentSource implements RepaymentSourcePort {
  public constructor(private readonly dispatcher: Asking) {}

  public async repaymentsFor(
    loanIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly Repayment[]> | undefined> {
    const out = new Map<string, Repayment[]>(loanIds.map((id) => [id, []]));
    for (let start = 0; start < loanIds.length; start += MAX_LOANS_PER_ASK) {
      const answer = await this.ask(loanIds.slice(start, start + MAX_LOANS_PER_ASK));
      if (answer === undefined) return undefined;
      for (const repayment of answer) {
        out.get(repayment.loanId)?.push({
          periodStart: repayment.periodStart,
          periodEnd: repayment.periodEnd,
          amountMinor: BigInt(repayment.amountMinor),
        });
      }
    }
    return out;
  }

  private async ask(loanIds: readonly string[]): Promise<readonly LoanRepaymentView[] | undefined> {
    try {
      const result = await runWithServiceGrant(
        {
          module: 'loans',
          operation: 'loans.balance',
          permits: [PayrollPermissions.readResult],
          reason: 'Reading what payroll took for these loans, to show what is still owed',
        },
        () =>
          asking<{ repayments: readonly LoanRepaymentView[] }, ReadLoanRepayments>(
            this.dispatcher,
            { queryName: 'payroll.loan-repayments', loanIds },
          ),
      );
      return result.ok ? result.value.repayments : undefined;
    } catch {
      return undefined;
    }
  }
}

interface PrimaryEmploymentQuery extends Query {
  readonly queryName: 'identity.primary-employment-for-membership';
  readonly membershipId: string;
}

/** Who "me" is, from the verified membership only. Every failure is "nobody". */
export class LoansAudienceDirectory implements LoansAudiencePort {
  public constructor(private readonly dispatcher: Asking) {}

  public async ownEmployment(): Promise<string | undefined> {
    const membershipId = currentMembershipId();
    if (membershipId === undefined) return undefined;
    try {
      const result = await runWithServiceGrant(
        {
          module: 'loans',
          operation: 'loans.my-loans',
          permits: ['identity.employment-link.read'],
          reason: 'resolving the caller’s own employment for their own loans',
        },
        () =>
          asking<EmploymentLinkView | undefined, PrimaryEmploymentQuery>(this.dispatcher, {
            queryName: 'identity.primary-employment-for-membership',
            membershipId,
          }),
      );
      return result.ok ? result.value?.employmentId : undefined;
    } catch {
      return undefined;
    }
  }
}
