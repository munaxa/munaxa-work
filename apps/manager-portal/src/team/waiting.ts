import { named, requestDays, type Language, type Translate } from '../shell/locale';
import type { ClaimView, EmploymentSummary, LeaveRequestView, LeaveTypeView } from './views';

/** One request or claim waiting for this manager's answer, as the bell lists it. */
export interface WaitingItem {
  /** Where on the page the item's own card is: `leave-<id>` or `claim-<id>`. */
  readonly anchor: string;
  readonly name: string;
  readonly detail: string;
}

/**
 * Leave on the manager's own step. A request still with the company doctor, or moved on to HR, is
 * not the manager's to answer, so it is not counted (the same rule as the phone app).
 */
export const isManagersLeave = (request: LeaveRequestView): boolean =>
  request.state === 'pending_approval' &&
  (request.awaiting === undefined || request.awaiting === 'line_manager');

/** A claim on the manager's own step; one already with HR is not theirs to answer. */
export const isManagersClaim = (claim: ClaimView): boolean =>
  claim.state === 'pending_approval' && claim.awaiting === 'line_manager';

export interface WaitingSources {
  readonly requests: readonly LeaveRequestView[];
  readonly claims: readonly ClaimView[];
  readonly members: readonly EmploymentSummary[];
  readonly types: readonly LeaveTypeView[];
  readonly t: Translate;
  readonly language: Language;
}

const personName = (sources: WaitingSources, employmentId: string): string =>
  named(sources.members.find((one) => one.employmentId === employmentId)?.name, sources.language) ??
  sources.t('team.unknownPerson');

const leaveItem = (sources: WaitingSources, request: LeaveRequestView): WaitingItem => {
  const type = sources.types.find((one) => one.leaveTypeId === request.leaveTypeId);
  const count = requestDays(request.days, request.totalMinutes);
  const days = count === '1' ? sources.t('ui.team.oneDay') : sources.t('ui.team.days', { count });
  const dates =
    request.fromDate === request.toDate
      ? request.fromDate
      : `${request.fromDate} – ${request.toDate}`;

  return {
    anchor: `leave-${request.leaveRequestId}`,
    name: personName(sources, request.employmentId),
    detail: [named(type?.name, sources.language) ?? '—', dates, days].join(' · '),
  };
};

const claimItem = (sources: WaitingSources, claim: ClaimView): WaitingItem => ({
  anchor: `claim-${claim.claimId}`,
  name: personName(sources, claim.employmentId),
  detail: [named(claim.typeName, sources.language) ?? '—', claim.workDate].join(' · '),
});

/**
 * Everything waiting for this manager, soonest first within leave and within claims (owner, 8 Dec
 * 2026: a bell with a number in the website's top bar).
 */
export const waitingItems = (sources: WaitingSources): readonly WaitingItem[] => [
  ...[...sources.requests.filter(isManagersLeave)]
    .sort((a, b) => a.fromDate.localeCompare(b.fromDate))
    .map((request) => leaveItem(sources, request)),
  ...[...sources.claims.filter(isManagersClaim)]
    .sort((a, b) => a.workDate.localeCompare(b.workDate))
    .map((claim) => claimItem(sources, claim)),
];
