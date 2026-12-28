import {
  currentMembershipId,
  runWithServiceGrant,
  type HandlerFailure,
  type Query,
  type Result,
} from '@work/kernel';
import type { EmploymentLinkView } from '@work/identity';
import type { EmploymentSnapshot, GradeView } from '@work/employment';
import type { OwnJobView } from '@work/people';

import type { Asking } from '../payroll/asking.js';

/**
 * Who "me" is, as an employment and its person, for the self-service reads that need the person
 * (People's own profile, Letters' own requests).
 *
 * **The only input is the membership the tenant middleware resolved** from a verified token and the
 * stored membership register (`currentMembershipId`). Nothing a caller sends reaches this class.
 *
 * Two published reads, each under its own bounded grant, the same ones Leave's and Payroll's
 * self-service already hold:
 *
 * ```text
 * membership → identity.primary-employment-for-membership   (identity.employment-link.read)
 * own employment → employment.read-employment               (employment.employment.read)
 * ```
 *
 * `people.person.read` is deliberately not in the second grant: only the employment's `personId`
 * is used, and the person's name is not needed to find them.
 *
 * **Every failure is "nobody".** An Identity or Employment outage answers no employment and no
 * person, which shows an empty profile and refuses a request: the wrong answer here is the one that
 * shows somebody else's address.
 */

const EMPLOYMENT_LINK_READ = 'identity.employment-link.read';
const EMPLOYMENT_READ = 'employment.employment.read';

export interface OwnEmployment {
  readonly employmentId: string;
  readonly personId: string;
}

interface PrimaryEmploymentQuery extends Query {
  readonly queryName: 'identity.primary-employment-for-membership';
  readonly membershipId: string;
}

interface ReadEmploymentQuery extends Query {
  readonly queryName: 'employment.read-employment';
  readonly employmentId: string;
}

interface ListGradesQuery extends Query {
  readonly queryName: 'employment.list-grades';
}

export class OwnEmploymentDirectory {
  public constructor(
    private readonly dispatcher: Asking,
    /** The module asking, named in every grant it opens, so the logs say who elevated. */
    private readonly module: string,
  ) {}

  public async own(): Promise<OwnEmployment | undefined> {
    const employment = (await this.snapshot())?.employment;

    return employment === undefined
      ? undefined
      : { employmentId: employment.employmentId, personId: employment.personId };
  }

  /**
   * My job for the Work app's "My profile" (owner, 28 Dec 2026): the grade's name, the contract
   * type in force today and the first day I worked here. The grade list is read under the same
   * bounded grant as the employment, and only the one grade's name leaves this method.
   */
  public async ownJob(): Promise<OwnJobView | undefined> {
    const snapshot = await this.snapshot();

    if (snapshot === undefined) return undefined;

    const { employment, contract } = snapshot;
    const code = employment.employmentClassCode;
    const grades =
      code === undefined
        ? undefined
        : await this.granted<readonly GradeView[], ListGradesQuery>(
            EMPLOYMENT_READ,
            'naming the grade on the caller’s own employment for their own profile',
            { queryName: 'employment.list-grades' },
          );
    const grade = grades?.find((row) => row.code === code);

    return {
      joinedOn: employment.originalHireDate,
      ...(grade === undefined ? {} : { grade: { en: grade.name.en, ar: grade.name.ar } }),
      ...(contract === undefined ? {} : { contractTypeCode: contract.contractTypeCode }),
    };
  }

  /** My employment as it stands today, re-checked against the link; `undefined` is nobody. */
  private async snapshot(): Promise<EmploymentSnapshot | undefined> {
    const membershipId = currentMembershipId();

    if (membershipId === undefined) return undefined;

    const link = await this.granted<EmploymentLinkView | undefined, PrimaryEmploymentQuery>(
      EMPLOYMENT_LINK_READ,
      'resolving the caller’s own employment for their own self-service record',
      { queryName: 'identity.primary-employment-for-membership', membershipId },
    );
    const employmentId = link?.employmentId;

    if (employmentId === undefined) return undefined;

    const snapshot = await this.granted<EmploymentSnapshot, ReadEmploymentQuery>(
      EMPLOYMENT_READ,
      'resolving whose person record the caller’s own employment belongs to',
      { queryName: 'employment.read-employment', employmentId },
    );
    const employment = snapshot?.employment;

    // Re-checked rather than trusted: the answer must be the employment that was asked about.
    if (employment === undefined || employment.employmentId !== employmentId) return undefined;

    return snapshot;
  }

  /** One read under one grant. A refusal or an outage is `undefined`, which every caller treats as nobody. */
  private async granted<TResult, TQuery extends Query>(
    permission: string,
    reason: string,
    query: TQuery,
  ): Promise<TResult | undefined> {
    try {
      const result: Result<TResult, HandlerFailure> = await runWithServiceGrant(
        {
          module: this.module,
          operation: `${this.module}.self-service`,
          permits: [permission],
          reason,
        },
        () => this.dispatcher.ask<TResult>(query),
      );

      return result.ok ? result.value : undefined;
    } catch {
      return undefined;
    }
  }
}
