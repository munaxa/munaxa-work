import type { ReactNode } from 'react';

import { ClaimDetails } from '../claims/claims';
import { statusOf } from '../home/figures';
import { Icon, type IconName } from '../shell/icons';
import type { Language, Translate } from '../shell/locale';
import { Empty, StatusPill } from '../shell/page-parts';
import { tabHref } from '../shell/portal-tabs';
import { Actions, Notes, Steps } from './requests';
import {
  KINDS,
  PAGE_SIZE,
  RANGES,
  STATUS_FILTERS,
  type Filters,
  type RequestKind,
  type Row,
  type StatusFilter,
} from './request-rows';

/** The list of the reader's requests: status tabs, filters, rows that open in place, pages. */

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
