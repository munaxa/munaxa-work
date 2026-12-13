import type { LeaveRequestView, LeaveTypeView } from '@work/leave/contracts';
import type { PendingApprovalView } from '@work/workflow/contracts';

import type { StepQueueItem } from '../leave/approval-steps';
import type { ClaimView } from '../leave/claim-values';
import { apiRead } from '../shell/api-request';
import { employmentNames } from '../shell/choices';
import type { Language } from '../shell/locale';
import { holds, type SessionProfile } from '../shell/session-profile';

/**
 * Everything waiting for the reader's answer, wherever it waits (owner test 10 Dec 2026: Home's
 * "Needs your decision" and the Approvals counts showed nothing while leave requests waited for
 * him). Approval processes are only one place: leave and claims keep their own steps, so a request
 * waits on the company doctor, on HR, or on the person's manager without ever reaching Workflow.
 *
 * Each list is read only when the reader holds the permission that list answers to, and as the
 * reader, so nobody sees a request they could not open. A list that did not answer is left out;
 * the others still show.
 */

export type WaitingKind = 'approval' | 'doctor' | 'hrLeave' | 'hrClaim' | 'teamLeave' | 'teamClaim';

export interface WaitingItem {
  readonly id: string;
  readonly kind: WaitingKind;
  /** What is asked: the leave or claim type, or the approval's process code. */
  readonly title: string | undefined;
  /** Who asked, when the reader may know. */
  readonly who: string | undefined;
  /** The date it concerns (the first day of leave, the claim's work date, the approval's start). */
  readonly date: string;
  readonly href: string;
  /**
   * For the step time limit (owner, 13 Dec 2026): when the request was made, which step it waits
   * on (1 for the first), and the flow whose limit applies, as `leave_type:<id>` or `claim_type:<id>`.
   */
  readonly askedAt?: string;
  readonly stepNumber?: number;
  readonly limitKey?: string;
}

/** The step a request waits on, counted from 1; the first when it names no steps. */
const stepNumberOf = (steps: readonly string[] | undefined, awaiting: string | undefined): number =>
  Math.max(1, (steps ?? []).indexOf(awaiting ?? '') + 1);

const timing = (
  askedAt: Date | string,
  steps: readonly string[] | undefined,
  awaiting: string | undefined,
  limitKey: string,
): Pick<WaitingItem, 'askedAt' | 'stepNumber' | 'limitKey'> => ({
  askedAt: String(askedAt),
  stepNumber: stepNumberOf(steps, awaiting),
  limitKey,
});

export interface Waiting {
  readonly items: readonly WaitingItem[];
  /** Workflow's own total, which may be more than its page, plus every leave and claim read. */
  readonly total: number;
}

interface Paged<TItem> {
  readonly items: readonly TItem[];
  readonly total?: number;
}

type Named = { readonly en?: string; readonly ar?: string } | undefined;

const textIn = (name: Named, language: Language): string | undefined =>
  (language === 'ar' ? name?.ar : name?.en) ?? name?.en ?? name?.ar;

const PAGE = 20;

const workflowItems = (page: Paged<PendingApprovalView>, language: Language): WaitingItem[] =>
  page.items.map((step) => ({
    id: `approval:${step.stepId}`,
    kind: 'approval',
    title: step.definitionCode,
    who: undefined,
    date: String(step.startedOn).slice(0, 10),
    href: `/approvals/${encodeURIComponent(step.instanceId)}?lang=${language}`,
  }));

const queueItems = (
  queue: { readonly items: readonly StepQueueItem[] },
  kind: 'doctor' | 'hrLeave',
  language: Language,
): WaitingItem[] =>
  queue.items.map((item) => ({
    id: `leave:${item.request.leaveRequestId}`,
    kind,
    title: textIn(item.leaveTypeName, language),
    who: textIn(item.employee?.name, language) ?? item.employee?.employmentNumber,
    date: item.request.fromDate,
    href: `/leave?lang=${language}`,
    ...timing(
      item.request.requestedAt,
      item.request.approvalSteps,
      item.request.awaiting,
      `leave_type:${item.request.leaveTypeId}`,
    ),
  }));

const claimItems = (
  claims: readonly ClaimView[],
  kind: 'hrClaim' | 'teamClaim',
  step: 'hr' | 'line_manager',
  names: ReadonlyMap<string, string>,
  language: Language,
): WaitingItem[] =>
  claims
    .filter((claim) => claim.state === 'pending_approval' && claim.awaiting === step)
    .map((claim) => ({
      id: `claim:${claim.claimId}`,
      kind,
      title: textIn(claim.typeName, language),
      who: names.get(claim.employmentId),
      date: claim.workDate,
      ...timing(
        claim.requestedAt,
        claim.approvalSteps,
        claim.awaiting,
        `claim_type:${claim.claimTypeId}`,
      ),
      href:
        kind === 'teamClaim'
          ? `/team/?lang=${language}`
          : claim.kind === 'expense'
            ? `/payroll/expenses?lang=${language}`
            : `/attendance?view=overtime&lang=${language}`,
    }));

/** A request on the manager's own step (an older request with no named steps is theirs too). */
const isManagersLeave = (request: LeaveRequestView): boolean =>
  request.state === 'pending_approval' &&
  (request.awaiting === undefined || request.awaiting === 'line_manager');

const when = <TValue>(
  allowed: boolean,
  read: () => Promise<TValue | undefined>,
): Promise<TValue | undefined> => (allowed ? read() : Promise.resolve(undefined));

interface TeamMember {
  readonly employmentId: string;
  readonly name?: Readonly<Record<string, string>>;
}

/** The manager's own step: their direct reports' leave and claims. */
const teamItems = async (language: Language): Promise<WaitingItem[]> => {
  const [requests, claims, members, types] = await Promise.all([
    apiRead<Paged<LeaveRequestView>>('/my-team/leave/requests'),
    apiRead<readonly ClaimView[]>('/my-team/leave/claims'),
    apiRead<Paged<TeamMember>>('/my-team/leave/members'),
    apiRead<Paged<LeaveTypeView>>('/my-team/leave/types'),
  ]);
  const names = new Map(
    (members?.items ?? []).flatMap((member) => {
      const name = textIn(member.name, language);
      return name === undefined ? [] : [[member.employmentId, name] as const];
    }),
  );
  const typeNames = new Map(
    (types?.items ?? []).map((type) => [type.leaveTypeId, textIn(type.name, language)] as const),
  );
  const leave: WaitingItem[] = (requests?.items ?? []).filter(isManagersLeave).map((request) => ({
    id: `leave:${request.leaveRequestId}`,
    kind: 'teamLeave',
    title: typeNames.get(request.leaveTypeId),
    who: names.get(request.employmentId),
    date: request.fromDate,
    href: `/team/?lang=${language}`,
    ...timing(
      request.requestedAt,
      request.approvalSteps,
      request.awaiting,
      `leave_type:${request.leaveTypeId}`,
    ),
  }));
  return [...leave, ...claimItems(claims ?? [], 'teamClaim', 'line_manager', names, language)];
};

/** HR's claims: those whose next step is HR's, named from the jobs the reader may read. */
const hrClaimItems = async (language: Language): Promise<WaitingItem[]> => {
  const [claims, names] = await Promise.all([
    apiRead<readonly ClaimView[]>('/leave/claims'),
    employmentNames(language),
  ]);
  return claims === undefined ? [] : claimItems(claims, 'hrClaim', 'hr', names, language);
};

export const loadWaiting = async (
  profile: SessionProfile | undefined,
  language: Language,
): Promise<Waiting | undefined> => {
  const can = (permission: string): boolean => holds(profile, permission);
  const [workflow, doctor, hr, hrClaims, team] = await Promise.all([
    when(can('workflow.approval.read-own'), () =>
      apiRead<Paged<PendingApprovalView>>(
        `/workflow/approvals/pending?page=1&size=${String(PAGE)}`,
      ),
    ),
    when(can('leave.approve-medical'), () =>
      apiRead<{ readonly items: readonly StepQueueItem[] }>(
        '/leave/approval-steps/company-doctor/requests',
      ),
    ),
    when(can('leave.approve'), () =>
      apiRead<{ readonly items: readonly StepQueueItem[] }>('/leave/approval-steps/hr/requests'),
    ),
    when(can('leave.approve') && can('leave.read'), () => hrClaimItems(language)),
    when(can('leave.read-team'), () => teamItems(language)),
  ]);
  const answered = [workflow, doctor, hr, hrClaims, team].some((list) => list !== undefined);
  if (!answered) return undefined;

  const leave = [
    ...(doctor === undefined ? [] : queueItems(doctor, 'doctor', language)),
    ...(hr === undefined ? [] : queueItems(hr, 'hrLeave', language)),
    ...(hrClaims ?? []),
    ...(team ?? []),
  ];
  // One request can wait on the reader twice over (an HR officer who is also the manager): once.
  const seen = new Set<string>();
  const unique = leave.filter((item) => !seen.has(item.id) && seen.add(item.id) !== undefined);
  const flows = workflow === undefined ? [] : workflowItems(workflow, language);
  const items = [...unique, ...flows].sort((left, right) => left.date.localeCompare(right.date));
  const flowTotal = workflow === undefined ? 0 : (workflow.total ?? workflow.items.length);
  return { items, total: unique.length + flowTotal };
};

/** Each flow's step time limit in hours, by `leave_type:<id>` or `claim_type:<id>`. */
export type StepLimits = ReadonlyMap<string, number>;

const HOUR_MS = 3_600_000;

/**
 * Past its flow's time limit: step n is due n x the limit after the request was made (the views
 * the reader holds do not say when an earlier step was decided). No limit, never late.
 */
export const pastTimeLimit = (item: WaitingItem, limits: StepLimits, now: Date): boolean => {
  const hours = item.limitKey === undefined ? undefined : limits.get(item.limitKey);
  if (hours === undefined || item.askedAt === undefined) return false;
  const asked = new Date(item.askedAt).getTime();
  if (Number.isNaN(asked)) return false;
  return now.getTime() - asked > hours * HOUR_MS * (item.stepNumber ?? 1);
};

/** The limits the company set, when the reader may read leave configuration. */
export const loadStepLimits = async (
  profile: SessionProfile | undefined,
): Promise<StepLimits | undefined> => {
  if (!holds(profile, 'leave.read')) return undefined;
  const found = await apiRead<{
    readonly items: readonly {
      readonly subjectKind: string;
      readonly subjectId: string;
      readonly hours: number;
    }[];
  }>('/leave/step-time-limits');
  return found === undefined
    ? undefined
    : new Map(
        found.items.map((one) => [`${one.subjectKind}:${one.subjectId}`, one.hours] as const),
      );
};
