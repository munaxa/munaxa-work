import {
  currentMembershipId,
  runWithServiceGrant,
  type HandlerFailure,
  type Query,
  type Result,
} from '@work/kernel';
import type { DelegationView, EmploymentLinkView } from '@work/identity';
import type { EmploymentSnapshot, EmploymentView } from '@work/employment';
import type { ApprovalCover, EmploymentSummary, LeaveAudiencePort } from '@work/leave';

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
/** Only for a stand-in: which absent managers the caller covers today. */
const DELEGATION_READ = 'identity.delegation.read';
/** Matches Identity's `APPROVAL_COVER_SCOPE`: the cover HR arranges for an approver. */
const APPROVAL_COVER_SCOPE = 'work.approvals';
/** Nobody stands in for more than a handful of managers at once. */
const MAX_COVERED = 10;
/** Only for `describe`: the legal name a portal shows beside an employment. Nothing finer. */
const PERSON_READ = 'people.person.read';
/** Matches Leave's own `MAX_TEAM`. A team larger than this is a department, and HR's job. */
const TEAM_PAGE = 100;

interface PrimaryEmploymentQuery extends Query {
  readonly queryName: 'identity.primary-employment-for-membership';
  readonly membershipId: string;
}

interface ActiveDelegationsQuery extends Query {
  readonly queryName: 'identity.active-delegations-for';
  readonly delegateMembershipId: string;
  readonly atInstant: Date;
}

interface ApprovalCoverForJobQuery extends Query {
  readonly queryName: 'identity.approval-cover-for-job';
  readonly approverEmploymentId: string;
  readonly atInstant: Date;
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

    const team = new Set(await this.reportsOf(own));
    // An approver's stand-in (owner ask, 6 Dec 2026): while HR's cover lasts, the stand-in also
    // decides for the absent manager's direct reports. Never their own request.
    for (const manager of await this.coveredManagers()) {
      for (const employmentId of await this.reportsOf(manager)) team.add(employmentId);
    }
    team.delete(own);
    return [...team].slice(0, TEAM_PAGE);
  }

  /** The caller's own direct reports, without any covered team (leave documents open on this). */
  public async directReports(): Promise<readonly string[]> {
    const own = await this.ownEmployment();

    if (own === undefined) return [];
    return (await this.reportsOf(own)).filter((employmentId) => employmentId !== own);
  }

  /** The direct reports of one manager, on the primary line, today, and active. */
  private async reportsOf(manager: string): Promise<readonly string[]> {
    const page = await this.granted<
      { readonly items: readonly EmploymentView[] },
      SearchEmploymentsQuery
    >(EMPLOYMENT_READ, 'listing the caller’s direct reports for their team’s leave', {
      queryName: 'employment.search',
      managerEmploymentId: manager,
      status: 'active',
      size: TEAM_PAGE,
    });

    // Re-checked rather than trusted: the filter is Employment's, and an access decision should not
    // rest on a filter somebody may one day make optional.
    return (page?.items ?? [])
      .filter((employment) => employment.managerEmploymentId === manager)
      .map((employment) => employment.employmentId);
  }

  /**
   * The managers the caller stands in for right now, by their jobs: HR's approval cover in
   * Identity, read for this caller only and at this instant, so a cover that ended or was withdrawn
   * covers nothing.
   */
  private async coveredManagers(): Promise<readonly string[]> {
    return (await this.coveringFor()).map((cover) => cover.employmentId);
  }

  /** The same covers, each with the instant it ends, for the stand-in's own note (13 Dec 2026). */
  public async coveringFor(): Promise<readonly ApprovalCover[]> {
    const membershipId = currentMembershipId();

    if (membershipId === undefined) return [];

    const covers = await this.granted<readonly DelegationView[], ActiveDelegationsQuery>(
      DELEGATION_READ,
      'finding the managers the caller stands in for, for their team’s leave',
      {
        queryName: 'identity.active-delegations-for',
        delegateMembershipId: membershipId,
        atInstant: new Date(),
      },
    );
    const managers: ApprovalCover[] = [];

    const ours = (covers ?? [])
      .filter((one) => one.scope === APPROVAL_COVER_SCOPE)
      .slice(0, MAX_COVERED);

    for (const cover of ours) {
      const link = await this.granted<EmploymentLinkView | undefined, PrimaryEmploymentQuery>(
        EMPLOYMENT_LINK_READ,
        'resolving the job of the manager the caller stands in for',
        {
          queryName: 'identity.primary-employment-for-membership',
          membershipId: cover.delegatorMembershipId,
        },
      );
      if (link?.employmentId !== undefined) {
        managers.push({
          employmentId: link.employmentId,
          effectiveTo: new Date(cover.effectiveTo),
        });
      }
    }
    return managers;
  }

  /**
   * Who stands in now for one approver. Leave asks it only for the caller's own line manager, so
   * the employee's waiting step can say who decides while the manager is away.
   */
  public async standInFor(approverEmploymentId: string): Promise<ApprovalCover | undefined> {
    const found = await this.granted<
      { readonly standInEmploymentId?: string; readonly effectiveTo?: Date },
      ApprovalCoverForJobQuery
    >(DELEGATION_READ, 'showing who decides for the caller’s line manager while they are away', {
      queryName: 'identity.approval-cover-for-job',
      approverEmploymentId,
      atInstant: new Date(),
    });

    return found?.standInEmploymentId === undefined || found.effectiveTo === undefined
      ? undefined
      : { employmentId: found.standInEmploymentId, effectiveTo: new Date(found.effectiveTo) };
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
