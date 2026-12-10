import type { ReactNode } from 'react';

import { ClaimDetails, claimed } from '../claims/claims';
import type { ClaimView } from '../claims/views';
import { statusOf } from '../home/figures';
import { Icon, type IconName } from '../shell/icons';
import { named, requestDays, type Language, type Translate } from '../shell/locale';
import { Empty, StatusPill } from '../shell/page-parts';
import { tabHref } from '../shell/portal-tabs';
import { Actions, Notes, Steps } from './requests';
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
const KINDS: readonly RequestKind[] = ['leave', 'overtime', 'expense', 'remote_work'];
const RANGES: readonly RangeFilter[] = ['3m', '6m', '12m', 'all'];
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
      .map(
        (request): Row => ({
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
        }),
      ),
    ...claims
      .filter((claim) => !GONE.has(claim.state))
      .map(
        (claim): Row => ({
          id: claim.claimId,
          kind: claim.kind,
          name: named(claim.typeName, language) ?? t(`ui.requests.kind.${claim.kind}`),
          details: claimed(claim, t),
          from: claim.workDate,
          to: claim.workDate,
          state: claim.state,
          submittedAt: new Date(claim.requestedAt).toISOString(),
          claim,
        }),
      ),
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

const ICON: Readonly<Record<RequestKind, IconName>> = {
  leave: 'calendar',
  overtime: 'clock',
  expense: 'coins',
  remote_work: 'laptop',
};

const hrefFor = (filters: Filters, language: Language, change: Partial<Filters>): string => {
  const next = { ...filters, ...change };
  const query = new URLSearchParams({ lang: language });

  if (next.status !== 'all') query.set('status', next.status);
  if (next.type !== 'all') query.set('type', next.type);
  if (next.range !== '3m') query.set('range', next.range);
  if (next.page > 1) query.set('page', String(next.page));
  return `${tabHref('requests', language).split('?')[0] ?? ''}?${query.toString()}`;
};

const submittedText = (iso: string, language: Language): string =>
  new Intl.DateTimeFormat(`${language}-u-nu-latn`, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Asia/Amman',
  }).format(new Date(iso));

/** The status tabs with their counts. */
export const StatusTabs = ({
  filters,
  counts,
  t,
  language,
}: {
  readonly filters: Filters;
  readonly counts: Readonly<Record<StatusFilter, number>>;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <nav aria-label={t('ui.requests.byStatus')} className="flex flex-wrap gap-2">
    {STATUS_FILTERS.map((status) => (
      <a
        key={status}
        href={hrefFor(filters, language, { status, page: 1 })}
        aria-current={filters.status === status ? 'page' : undefined}
        className="me-chip"
      >
        {t(`ui.requests.status.${status}`)}
        <span className="me-chip-count">{counts[status]}</span>
      </a>
    ))}
  </nav>
);

/** Type and date filters: a plain GET form, so it works without script. */
export const FilterBar = ({
  filters,
  t,
  language,
}: {
  readonly filters: Filters;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <form
    method="get"
    action={tabHref('requests', language).split('?')[0]}
    className="me-panel flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-card p-4"
  >
    <input type="hidden" name="lang" value={language} />
    {filters.status === 'all' ? null : <input type="hidden" name="status" value={filters.status} />}
    <label className="flex min-w-44 flex-1 flex-col gap-1 text-sm">
      <span className="text-muted-foreground">{t('ui.requests.type')}</span>
      <select
        name="type"
        defaultValue={filters.type}
        className="h-10 rounded-xl border border-border bg-card px-3"
      >
        <option value="all">{t('ui.requests.allTypes')}</option>
        {KINDS.map((kind) => (
          <option key={kind} value={kind}>
            {t(`ui.requests.kind.${kind}`)}
          </option>
        ))}
      </select>
    </label>
    <label className="flex min-w-44 flex-1 flex-col gap-1 text-sm">
      <span className="text-muted-foreground">{t('ui.requests.range')}</span>
      <select
        name="range"
        defaultValue={filters.range}
        className="h-10 rounded-xl border border-border bg-card px-3"
      >
        {RANGES.map((range) => (
          <option key={range} value={range}>
            {t(`ui.requests.ranges.${range}`)}
          </option>
        ))}
      </select>
    </label>
    <button type="submit" className="me-button me-button-primary h-10">
      {t('ui.requests.apply')}
    </button>
    <a href={tabHref('requests', language)} className="me-button h-10 text-primary">
      <Icon name="rotate" size={16} />
      {t('ui.requests.reset')}
    </a>
  </form>
);

const GRID =
  'md:grid md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,10rem)_minmax(0,1fr)_1.5rem] md:items-center md:gap-3';

/** What the request says and what can still be done with it, shown when its row opens. */
const RowDetails = ({
  row,
  t,
  language,
}: {
  readonly row: Row;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <div className="mx-4 mb-3 flex flex-col gap-3 rounded-xl bg-muted/40 p-4">
    {row.leave === undefined ? null : (
      <>
        <Steps request={row.leave} t={t} />
        <Notes request={row.leave} t={t} />
        <Actions request={row.leave} t={t} language={language} />
      </>
    )}
    {row.claim === undefined ? null : <ClaimDetails claim={row.claim} t={t} language={language} />}
  </div>
);

/** One request on the list, opening in place. */
const RequestRow = ({
  row,
  t,
  language,
}: {
  readonly row: Row;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <li id={`request-${row.id}`} className="scroll-mt-24">
    <details className="group">
      <summary
        className={`flex cursor-pointer list-none flex-col gap-1 rounded-xl px-4 py-3 hover:bg-muted/60 ${GRID}`}
      >
        <span className="flex items-center gap-2 font-semibold">
          <span className="text-primary">
            <Icon name={ICON[row.kind]} size={18} />
          </span>
          {row.name}
        </span>
        <span className="text-sm">{row.details}</span>
        <span className="text-sm" dir="ltr">
          {row.from === row.to ? row.from : `${row.from} → ${row.to}`}
        </span>
        <span>
          <StatusPill status={statusOf(row.state)}>
            {row.claim === undefined
              ? t(`leave.state.${row.state}`)
              : t(`claims.state.${row.state}`)}
          </StatusPill>
        </span>
        <span className="text-sm text-muted-foreground">
          {submittedText(row.submittedAt, language)}
        </span>
        <span className="hidden justify-end text-primary md:flex">
          <span className="sr-only">{t('ui.requests.view')}</span>
          <Icon name="eye" size={18} />
        </span>
      </summary>
      <RowDetails row={row} t={t} language={language} />
    </details>
  </li>
);

/** Which rows are shown out of how many, and the page links. */
const Pager = ({
  filters,
  page,
  pages,
  first,
  total,
  t,
  language,
}: {
  readonly filters: Filters;
  readonly page: number;
  readonly pages: number;
  readonly first: number;
  readonly total: number;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <div className="flex flex-wrap items-center justify-between gap-3 px-2 pt-2 text-sm">
    <p>
      {t('ui.requests.showing', {
        from: String(first + 1),
        to: String(Math.min(first + PAGE_SIZE, total)),
        total: String(total),
      })}
    </p>
    {pages === 1 ? null : (
      <nav aria-label={t('ui.requests.pages')} className="flex gap-1">
        {Array.from({ length: pages }, (_, index) => index + 1).map((number) => (
          <a
            key={number}
            href={hrefFor(filters, language, { page: number })}
            aria-current={number === page ? 'page' : undefined}
            className={`flex size-9 items-center justify-center rounded-lg border border-border ${
              number === page ? 'bg-primary text-primary-foreground' : 'bg-card'
            }`}
          >
            {number}
          </a>
        ))}
      </nav>
    )}
  </div>
);

/** One page of the list; each row opens in place to what the request says and what can be done. */
export const RequestList = ({
  rows,
  filters,
  total,
  t,
  language,
}: {
  readonly rows: readonly Row[];
  readonly filters: Filters;
  readonly total: number;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  if (total === 0) {
    return (
      <div className="me-panel rounded-2xl border border-border bg-card p-5">
        <Empty icon="requests">{t('ui.requests.none')}</Empty>
      </div>
    );
  }
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(filters.page, pages);
  const first = (page - 1) * PAGE_SIZE;

  return (
    <div className="me-panel flex flex-col gap-2 rounded-2xl border border-border bg-card p-4">
      <div
        aria-hidden="true"
        className={`hidden rounded-xl px-4 py-3 text-sm font-semibold md:grid ${GRID} me-tone-rose`}
      >
        <span>{t('ui.requests.type')}</span>
        <span>{t('ui.requests.details')}</span>
        <span>{t('ui.requests.fromTo')}</span>
        <span>{t('mine.stateHeading')}</span>
        <span>{t('ui.requests.submitted')}</span>
        <span />
      </div>
      <ul className="flex flex-col divide-y divide-border">
        {rows.slice(first, first + PAGE_SIZE).map((row) => (
          <RequestRow key={row.id} row={row} t={t} language={language} />
        ))}
      </ul>
      <Pager
        filters={filters}
        page={page}
        pages={pages}
        first={first}
        total={total}
        t={t}
        language={language}
      />
    </div>
  );
};
