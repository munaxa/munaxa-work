/**
 * Who "me" and "my team" are, for the caller of the current request.
 *
 * **Resolved on the server, from the authenticated membership, and never from the wire.** The
 * composition root implements it against Identity (the caller's primary, still-linked employment)
 * and Employment (the employments whose primary line manager, today, is that employment), each
 * under a bounded service grant. A handler that takes an `employmentId` from a portal body would
 * let anybody read anybody's leave by changing a field; the self-service handlers take none.
 *
 * **Absence is an answer, and the safe one.** A caller with no linked employment has no own leave
 * and no team, so every own or team read returns nothing and every own or team write is refused.
 * The default adapter below answers exactly that, so a composition that forgets to wire this port
 * fails closed rather than open.
 */
export interface LeaveAudiencePort {
  /** The caller's own primary employment, or `undefined` when they hold none. */
  ownEmployment(): Promise<string | undefined>;
  /** The caller's direct reports, by employment. Empty when they manage nobody. Bounded. */
  teamEmployments(): Promise<readonly string[]>;
  /**
   * Only the caller's own direct reports, without the teams of managers they stand in for. Leave
   * documents (sick notes) open on this line only (security review L-5, 6 Dec 2026). A composition
   * that has no stand-ins may leave it out; `teamEmployments` is then the same list.
   */
  directReports?(): Promise<readonly string[]>;
  /** The employment's primary line manager today, by employment. Used to show where a request is routed. */
  lineManagerOf(employmentId: string): Promise<string | undefined>;
  /**
   * Who these employments are, by name and number, for a portal that would otherwise show
   * identifiers. Only ever called with the caller's own employment, their manager's, or their
   * team's, which the handlers resolved above; never with an identifier a caller supplied.
   */
  describe(employmentIds: readonly string[]): Promise<readonly EmploymentSummary[]>;
  /**
   * The approvers the caller stands in for right now, by job, with the instant each cover ends
   * (owner, 13 Dec 2026: the app tells a stand-in "You are approving for X until ..."). Optional:
   * a composition without stand-ins has none.
   */
  coveringFor?(): Promise<readonly ApprovalCover[]>;
  /**
   * Who stands in right now for one approver, by job. Only ever called with the caller's own line
   * manager, so an employee's waiting step can read "X (standing in for Y)".
   */
  standInFor?(approverEmploymentId: string): Promise<ApprovalCover | undefined>;
}

/** One approver's stand-in: the other side's job, and the instant the cover ends (excluded). */
export interface ApprovalCover {
  readonly employmentId: string;
  readonly effectiveTo: Date;
}

/** An employment as a portal names it. No personal data beyond the legal name. */
export interface EmploymentSummary {
  readonly employmentId: string;
  readonly employmentNumber?: string;
  /** The person's legal name by language, when Employment could resolve it. */
  readonly name?: Readonly<Record<string, string>>;
}

/** Nobody is anybody. What a composition without Identity and Employment honestly answers. */
export const noAudience: LeaveAudiencePort = {
  ownEmployment: () => Promise.resolve(undefined),
  teamEmployments: () => Promise.resolve([]),
  lineManagerOf: () => Promise.resolve(undefined),
  describe: () => Promise.resolve([]),
};
