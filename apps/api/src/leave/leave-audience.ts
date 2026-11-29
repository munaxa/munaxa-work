import {
  currentMembershipId,
  runWithServiceGrant,
  type HandlerFailure,
  type Query,
  type Result,
} from '@work/kernel';
import type { EmploymentLinkView } from '@work/identity';
import type { EmploymentSnapshot, EmploymentView } from '@work/employment';
import type { EmploymentSummary, LeaveAudiencePort } from '@work/leave';

import type { Asking } from '../payroll/asking.js';

/**
 * Who "me" and "my team" are, for Leave's self-service handlers.
 *
 * **The only input is the membership the tenant middleware resolved** from a verified token and the
 * stored membership register (`currentMembershipId`). Nothing a caller sends reaches this class, so
 * nothing a caller sends can widen what "my leave" or "my team" covers.
 *
 * **Three published reads, each under its own bounded grant**, the same two the approvals engine's
 * reporting-line adapter already holds (`WorkflowReportingLine`), and nothing more:
 *
 * ```text
 * membership → identity.primary-employment-for-membership   (identity.employment-link.read)
 * own employment → employment.search {managerEmploymentId}  (employment.employment.read)
 * any employment → employment.read-employment               (employment.employment.read)
 * ```
 *
 * The grants permit the reads and nothing else. Only `describe` adds `people.person.read`, so the
 * legal name a portal shows can be resolved; People's finer permissions (identifiers, contact,
 * sensitive fields) are not in any grant here, so nothing finer than a name can come back.
 *
 * **Every failure is "nobody", never "everybody".** An Identity or Employment outage answers no own
 * employment and an empty team, which refuses every own or team write and shows an empty page. That
 * is the safe direction for an access check: the wrong answer here is the one that lets somebody
 * read a colleague's leave.
 *
 * **"Team" means direct reports on the primary line, today, and active.** One level, like the
 * approvals engine (P-3, P-4): a manager's manager decides through HR's register, not by
 * recursion here.
 */

const EMPLOYMENT_LINK_READ = 'identity.employment-link.read';
const EMPLOYMENT_READ = 'employment.employment.read';
/** Only for `describe`: the legal name a portal shows beside an employment. Nothing finer. */
const PERSON_READ = 'people.person.read';
/** Matches Leave's own `MAX_TEAM`. A team larger than this is a department, and HR's job. */
const TEAM_PAGE = 100;

interface PrimaryEmploymentQuery extends Query {
  readonly queryName: 'identity.primary-employment-for-membership';
  readonly membershipId: string;
}

interface SearchEmploymentsQuery extends Query {
  readonly queryName: 'employment.search';
  readonly managerEmploymentId: string;
  readonly status: 'active';
  readonly size: number;
}

interface ReadEmploymentQuery extends Query {
  readonly queryName: 'employment.read-employment';
  readonly employmentId: string;
}

export class LeaveAudienceDirectory implements LeaveAudiencePort {
  public constructor(private readonly dispatcher: Asking) {}

  public async ownEmployment(): Promise<string | undefined> {
    const membershipId = currentMembershipId();

    if (membershipId === undefined) return undefined;

    const link = await this.granted<EmploymentLinkView | undefined, PrimaryEmploymentQuery>(
      EMPLOYMENT_LINK_READ,
      'resolving the caller’s own employment for their own leave',
      { queryName: 'identity.primary-employment-for-membership', membershipId },
    );

    return link?.employmentId;
  }

  public async teamEmployments(): Promise<readonly string[]> {
    const own = await this.ownEmployment();

    if (own === undefined) return [];

    const page = await this.granted<
      { readonly items: readonly EmploymentView[] },
      SearchEmploymentsQuery
    >(EMPLOYMENT_READ, 'listing the caller’s direct reports for their team’s leave', {
      queryName: 'employment.search',
      managerEmploymentId: own,
      status: 'active',
      size: TEAM_PAGE,
    });

    // Re-checked rather than trusted: the filter is Employment's, and an access decision should not
    // rest on a filter somebody may one day make optional. Never the caller's own employment.
    return (page?.items ?? [])
      .filter((employment) => employment.managerEmploymentId === own)
      .map((employment) => employment.employmentId)
      .filter((employmentId) => employmentId !== own);
  }

  public async lineManagerOf(employmentId: string): Promise<string | undefined> {
    const snapshot = await this.granted<EmploymentSnapshot, ReadEmploymentQuery>(
      EMPLOYMENT_READ,
      'showing which line manager an undecided leave request is waiting with',
      { queryName: 'employment.read-employment', employmentId },
    );

    return snapshot?.employment.managerEmploymentId;
  }

  public async describe(employmentIds: readonly string[]): Promise<readonly EmploymentSummary[]> {
    const summaries: EmploymentSummary[] = [];

    for (const employmentId of employmentIds.slice(0, TEAM_PAGE)) {
      const snapshot = await this.granted<EmploymentSnapshot, ReadEmploymentQuery>(
        [EMPLOYMENT_READ, PERSON_READ],
        'naming the caller, their manager or their direct reports in a self-service portal',
        { queryName: 'employment.read-employment', employmentId },
      );

      if (snapshot !== undefined) summaries.push(summaryOf(snapshot.employment));
    }
    return summaries;
  }

  /** One read under one grant. A refusal or an outage is `undefined`, which every caller treats as nobody. */
  private async granted<TResult, TQuery extends Query>(
    permission: string | readonly string[],
    reason: string,
    query: TQuery,
  ): Promise<TResult | undefined> {
    try {
      const result: Result<TResult, HandlerFailure> = await runWithServiceGrant(
        {
          module: 'leave',
          operation: 'leave.self-service',
          permits: typeof permission === 'string' ? [permission] : [...permission],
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

const summaryOf = (employment: EmploymentView): EmploymentSummary => ({
  employmentId: employment.employmentId,
  employmentNumber: employment.employmentNumber,
  ...(employment.personName === undefined ? {} : { name: employment.personName }),
});
