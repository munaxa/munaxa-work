import {
  currentMembershipId,
  runWithServiceGrant,
  type HandlerFailure,
  type Query,
  type Result,
} from '@work/kernel';
import type { AttendanceAudiencePort } from '@work/attendance';
import type { EmploymentLinkView } from '@work/identity';

import type { Asking } from '../leave/leave.composition.js';

/**
 * Who "me" is, for an employee's own attendance (`me/attendance`, the Munaxa Work mobile app).
 *
 * **The only input is the membership the tenant middleware resolved** from a verified token and the
 * stored membership register (`currentMembershipId`). Nothing a caller sends reaches this class.
 *
 * One published read, under one bounded grant, the same one Leave's and Payroll's self-service use:
 *
 * ```text
 * membership → identity.primary-employment-for-membership   (identity.employment-link.read)
 * ```
 *
 * **Every failure is "nobody".** An Identity outage answers no employment, which refuses the punch
 * and shows no days: the wrong answer here is time recorded against somebody else.
 */

const EMPLOYMENT_LINK_READ = 'identity.employment-link.read';

interface PrimaryEmploymentQuery extends Query {
  readonly queryName: 'identity.primary-employment-for-membership';
  readonly membershipId: string;
}

export class AttendanceAudienceDirectory implements AttendanceAudiencePort {
  public constructor(private readonly dispatcher: Asking) {}

  public async ownEmployment(): Promise<string | undefined> {
    const checked = await this.ownEmploymentChecked();

    return checked ?? undefined;
  }

  /** `undefined` when the caller has no employment; `null` when Identity could not say. */
  public async ownEmploymentChecked(): Promise<string | null | undefined> {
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
            module: 'attendance',
            operation: 'attendance.own-attendance',
            permits: [EMPLOYMENT_LINK_READ],
            reason: 'resolving the caller’s own employment for their own attendance',
          },
          () => this.dispatcher.ask<EmploymentLinkView | undefined>(query),
        );

      return result.ok ? result.value?.employmentId : null;
    } catch {
      return null;
    }
  }
}
