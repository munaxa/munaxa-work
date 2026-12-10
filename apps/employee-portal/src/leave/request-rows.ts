import { claimed } from '../claims/claims';
import type { ClaimView } from '../claims/views';
import { named, requestDays, type Language, type Translate } from '../shell/locale';
import type { LeaveRequestView, LeaveTypeView } from './views';

/**
 * Every request of the reader's in one list (owner mockup "My Requests", 10 Dec 2026): leave,
 * overtime, expenses and days at home, with counts by status, filters by status, type and date,
 * and pages of ten. Each row opens to its approval steps, notes, files and the way to cancel it.
 *
 * The filters are a plain form and links, read on the server: the list works without script, and
 * a filter value that is not one of ours is ignored rather than trusted.
 */

export type RequestKind = 'leave' | 'overtime' | 'expense' | 'remote_work';
export type StatusFilter = 'all' | 'pending' | 'approved' | 'rejected';
export type RangeFilter = '3m' | '6m' | '12m' | 'all';

export const STATUS_FILTERS: readonly StatusFilter[] = ['all', 'pending', 'approved', 'rejected'];
export const KINDS: readonly RequestKind[] = ['leave', 'overtime', 'expense', 'remote_work'];
export const RANGES: readonly RangeFilter[] = ['3m', '6m', '12m', 'all'];
export const PAGE_SIZE = 10;

export interface Filters {
  readonly status: StatusFilter;
  readonly type: RequestKind | 'all';
  readonly range: RangeFilter;
  readonly page: number;
}

const oneOf = <TValue extends string>(
  value: string | undefined,
  allowed: readonly TValue[],
  fallback: TValue,
): TValue => ((allowed as readonly string[]).includes(value ?? '') ? (value as TValue) : fallback);

/** The filters from the address bar, each checked against what it may be. */
export const filtersOf = (read: (name: string) => string | undefined): Filters => {
  const page = Number.parseInt(read('page') ?? '1', 10);

  return {
    status: oneOf(read('status'), STATUS_FILTERS, 'all'),
    type: oneOf<RequestKind | 'all'>(read('type'), ['all', ...KINDS], 'all'),
    range: oneOf(read('range'), RANGES, '3m'),
    page: Number.isInteger(page) && page > 0 && page < 10_000 ? page : 1,
  };
};

export interface Row {
  readonly id: string;
  readonly kind: RequestKind;
  readonly name: string;
  readonly details: string;
  readonly from: string;
  readonly to: string;
  readonly state: string;
  readonly submittedAt: string;
  readonly leave?: LeaveRequestView;
  readonly claim?: ClaimView;
}

const GONE = new Set(['withdrawn', 'cancelled']);

/** "1 day", "2 days": one day is not "1 days". */
export const daysText = (days: string, t: Translate): string =>
  days === '1' ? t('ui.oneDay') : t('requests.days', { days });

/** Leave and claims as one list, newest first; ones the reader took back are left out. */
export const rowsOf = (
  requests: readonly LeaveRequestView[],
  claims: readonly ClaimView[],
  types: readonly LeaveTypeView[],
  t: Translate,
  language: Language,
): readonly Row[] =>
  [
    ...requests
      .filter((request) => !GONE.has(request.state))
      .map((request): Row => ({
        id: request.leaveRequestId,
        kind: 'leave',
        name:
          named(types.find((type) => type.leaveTypeId === request.leaveTypeId)?.name, language) ??
          '—',
        details: daysText(requestDays(request.days, request.totalMinutes), t),
        from: request.fromDate,
        to: request.toDate,
        state: request.state,
        submittedAt: new Date(request.requestedAt).toISOString(),
        leave: request,
      })),
    ...claims
      .filter((claim) => !GONE.has(claim.state))
      .map((claim): Row => ({
        id: claim.claimId,
        kind: claim.kind,
        name: named(claim.typeName, language) ?? t(`ui.requests.kind.${claim.kind}`),
        details: claimed(claim, t),
        from: claim.workDate,
        to: claim.workDate,
        state: claim.state,
        submittedAt: new Date(claim.requestedAt).toISOString(),
        claim,
      })),
  ].sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));

const MONTHS: Readonly<Record<RangeFilter, number | undefined>> = {
  '3m': 3,
  '6m': 6,
  '12m': 12,
  all: undefined,
};

const matchesStatus = (row: Row, status: StatusFilter): boolean =>
  status === 'all' ||
  (status === 'pending' && (row.state === 'pending_approval' || row.state === 'draft')) ||
  row.state === status;

/** The rows the type and date filters keep, before the status tabs and the page. */
export const inRange = (rows: readonly Row[], filters: Filters, nowMs: number): readonly Row[] => {
  const months = MONTHS[filters.range];
  const since =
    months === undefined
      ? ''
      : new Date(nowMs - months * 31 * 86_400_000).toISOString().slice(0, 10);

  return rows.filter(
    (row) =>
      (filters.type === 'all' || row.kind === filters.type) &&
      (since === '' || row.submittedAt.slice(0, 10) >= since || row.to >= since),
  );
};

export const countsOf = (rows: readonly Row[]): Readonly<Record<StatusFilter, number>> => ({
  all: rows.length,
  pending: rows.filter((row) => matchesStatus(row, 'pending')).length,
  approved: rows.filter((row) => matchesStatus(row, 'approved')).length,
  rejected: rows.filter((row) => matchesStatus(row, 'rejected')).length,
});

export const shownRows = (rows: readonly Row[], filters: Filters): readonly Row[] =>
  rows.filter((row) => matchesStatus(row, filters.status));
