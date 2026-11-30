import {
  currentMembershipId,
  runWithServiceGrant,
  type HandlerFailure,
  type Query,
  type Result,
} from '@work/kernel';
import type { EmploymentLinkView } from '@work/identity';
import type { PayrollAudiencePort } from '@work/payroll';

import type { Asking } from './asking.js';

/**
 * Who "me" is, for the employee portal's payslips.
 *
 * **The only input is the membership the tenant middleware resolved** from a verified token and the
 * stored membership register (`currentMembershipId`). Nothing a caller sends reaches this class.
 *
 * One published read, under one bounded grant, the same one Leave's self-service uses:
 *
 * ```text
 * membership → identity.primary-employment-for-membership   (identity.employment-link.read)
 * ```
 *
 * **Every failure is "nobody".** An Identity outage answers no employment, which shows an empty
 * list and refuses every payslip: the wrong answer here is the one that shows somebody else's pay.
 */

const EMPLOYMENT_LINK_READ = 'identity.employment-link.read';

interface PrimaryEmploymentQuery extends Query {
  readonly queryName: 'identity.primary-employment-for-membership';
  readonly membershipId: string;
}

export class PayrollAudienceDirectory implements PayrollAudiencePort {
  public constructor(private readonly dispatcher: Asking) {}

  public async ownEmployment(): Promise<string | undefined> {
    const membershipId = currentMembershipId();

    if (membershipId === undefined) return undefined;

    const query: PrimaryEmploymentQuery = {
      queryName: 'identity.primary-employment-for-membership',
      membershipId,
    };

    try {
      const result: Result<EmploymentLinkView | undefined, HandlerFailure> =
        await runWithServiceGrant(
          {
            module: 'payroll',
            operation: 'payroll.own-payslips',
            permits: [EMPLOYMENT_LINK_READ],
            reason: 'resolving the caller’s own employment for their own payslips',
          },
          () => this.dispatcher.ask<EmploymentLinkView | undefined>(query),
        );

      return result.ok ? result.value?.employmentId : undefined;
    } catch {
      return undefined;
    }
  }
}
