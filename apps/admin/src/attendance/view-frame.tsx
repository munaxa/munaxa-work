import type { ReactNode } from 'react';
import type { AttendanceDashboardView } from '@work/attendance/contracts';

import { FilterSelect } from '../people/filter-select';
import type { JobPerson } from '../shell/choices';
import { PageNumbers, type PagePosition } from '../shell/page-numbers';
import { UiIcon, type UiIconName } from '../shell/ui-icons';

import type { AttendanceProps } from './frame';
import type { Language } from './locale';
import { overviewHref, TileLink, type TileSpec } from './overview-tiles';

/**
 * The parts every Attendance view shares (owner, 10 Dec 2026: "all button pages under attendance
 * should be unified"): the same tiles under the tabs, the same filter row with its Download Excel
 * button, the same table panel with page numbers, the same pills and the same ⋮ menu. Each view
 * (`exceptions-view.tsx`, `days-view.tsx`, `corrections-view.tsx`) only says what goes in them.
 */

export type Parameter = (name: string) => string | undefined;

/** A whole page number from the address; 1 when none or a bad one. */
export const pageNumberOf = (value: string | undefined): number => {
  const parsed = Number.parseInt(value ?? '1', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
};

const CIVIL_DATE = /^\d{4}-\d{2}-\d{2}$/u;

/** The filters a view's address carries: only the names it knows, dates only as dates. */
export const filtersFrom = (
  parameter: Parameter,
  names: readonly string[],
): Readonly<Record<string, string>> => {
  const chosen: Record<string, string> = {};
  for (const name of names) {
    const value = parameter(name)?.trim();
    if (value === undefined || value === '' || value.length > 100) continue;
    if (name.endsWith('Date') && !CIVIL_DATE.test(value)) continue;
    chosen[name] = value;
  }
  return chosen;
};

/** A view's address with its filters and one page chosen. */
export const viewHref = (
  view: string,
  language: Language,
  filters: Readonly<Record<string, string>>,
  page: number,
): string =>
  `/attendance?${new URLSearchParams({
    view,
    ...filters,
    ...(page > 1 ? { page: String(page) } : {}),
    lang: language,
  }).toString()}`;

type LinkedSpec = TileSpec & { readonly href: string };

/** The tiles' figures and where each one leads. */
const summarySpecs = (
  t: (key: string) => string,
  language: Language,
  dashboard: AttendanceDashboardView,
  today: string,
): readonly LinkedSpec[] => {
  const label = (key: string): string => t(`admin.attendanceOverview.${key}`);
  const open = (tile: 'expected' | 'atWork' | 'late' | 'absent'): string =>
    overviewHref(language, today, today, tile);
  return [
    {
      key: 'expected',
      icon: 'users',
      tone: 'rose',
      label: label('expected'),
      value: dashboard.expected,
      href: open('expected'),
    },
    {
      key: 'atWork',
      icon: 'monitorCheck',
      tone: 'green',
      label: label('atWork'),
      value: dashboard.present,
      href: open('atWork'),
    },
    {
      key: 'late',
      icon: 'clock',
      tone: 'amber',
      label: label('late'),
      value: dashboard.late,
      href: open('late'),
    },
    {
      key: 'absent',
      icon: 'calendarX',
      tone: 'lavender',
      label: label('absent'),
      value: dashboard.absencePendingExplanation,
      href: open('absent'),
    },
    {
      key: 'open',
      icon: 'alert',
      tone: 'red',
      label: label('openExceptions'),
      value: dashboard.openExceptions,
      href: viewHref('exceptions', language, {}, 1),
    },
    {
      key: 'stale',
      icon: 'switch',
      tone: 'sky',
      label: label('awaitingRecalculation'),
      value: dashboard.awaitingRecalculation,
      href: viewHref('days', language, {}, 1),
    },
  ];
};

/** Today's counts as the same tiles on every view but the Overview, each opening its people. */
export const SummaryTiles = ({
  t,
  language,
  dashboard,
  today,
}: AttendanceProps & {
  readonly language: Language;
  readonly dashboard: AttendanceDashboardView | undefined;
  readonly today: string;
}): ReactNode => {
  if (dashboard === undefined) return null;
  const specs = summarySpecs(t, language, dashboard, today);
  return (
    <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
      {specs.map((spec) => (
        <li key={spec.key}>
          <TileLink spec={spec} href={spec.href} open={false} />
        </li>
      ))}
    </ul>
  );
};

/**
 * The filter row: an ordinary GET form, so the address says what was chosen and a filter works
 * without script. Choosing a filter starts again at page 1.
 */
export const FilterRow = ({
  t,
  view,
  language,
  excel,
  action = '/attendance',
  children,
}: AttendanceProps & {
  /** The page the filters reload; Attendance unless another section uses the row. */
  readonly action?: string;
  readonly view: string;
  readonly language: Language;
  /** The Excel download for what the view lists, where one exists. */
  readonly excel?: string | undefined;
  readonly children: ReactNode;
}): ReactNode => (
  <form method="get" action={action} role="search" className="flex flex-wrap items-center gap-3">
    <input type="hidden" name="view" value={view} />
    <input type="hidden" name="lang" value={language} />
    {children}
    <button type="submit" className="sr-only">
      {t('admin.attendanceList.apply')}
    </button>
    {excel === undefined ? null : (
      <a
        href={excel}
        className="ms-auto inline-flex h-12 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
      >
        <UiIcon name="download" size={18} />
        {t('admin.attendanceOverview.downloadExcel')}
      </a>
    )}
  </form>
);

/** From and to dates in one box. */
export const DateRange = ({
  t,
  from,
  to,
}: AttendanceProps & {
  readonly from: string | undefined;
  readonly to: string | undefined;
}): ReactNode => (
  <span className="flex h-12 items-center gap-2 rounded-xl border border-border bg-card px-3 shadow-xs focus-within:ring-2 focus-within:ring-ring">
    <UiIcon name="calendar" size={18} className="shrink-0 text-primary" />
    <label className="flex items-center">
      <span className="sr-only">{t('admin.attendanceList.from')}</span>
      <input
        type="date"
        name="fromDate"
        defaultValue={from ?? ''}
        className="bg-transparent text-sm font-medium focus:outline-none"
      />
    </label>
    <span aria-hidden="true" className="text-muted-foreground">
      –
    </span>
    <label className="flex items-center">
      <span className="sr-only">{t('admin.attendanceList.to')}</span>
      <input
        type="date"
        name="toDate"
        defaultValue={to ?? ''}
        className="bg-transparent text-sm font-medium focus:outline-none"
      />
    </label>
  </span>
);

/** One dropdown filter of the row. */
export const Choose = ({
  t,
  name,
  label,
  value,
  icon,
  options,
}: AttendanceProps & {
  readonly name: string;
  readonly label: string;
  readonly value: string | undefined;
  readonly icon: UiIconName;
  readonly options: readonly { readonly value: string; readonly label: string }[];
}): ReactNode => (
  <FilterSelect
    name={name}
    label={label}
    allLabel={label}
    value={value}
    options={options}
    icon={<UiIcon name={icon} />}
    searchLabel={t('admin.people.filterSearch')}
    emptyLabel={t('admin.people.filterEmpty')}
  />
);

/** The person filter: everyone still working here, by name and employee number. */
export const personOptions = (
  jobs: ReadonlyMap<string, JobPerson>,
): readonly { readonly value: string; readonly label: string }[] =>
  [...jobs.entries()]
    .filter(([, job]) => !job.ended)
    .map(([id, job]) => ({
      value: id,
      label: job.name === undefined ? job.number : `${job.name} (${job.number})`,
    }))
    .sort((left, right) => left.label.localeCompare(right.label));

/** The table panel: the table, and the page numbers under it. */
export const ListPanel = ({
  t,
  language,
  position,
  href,
  empty,
  children,
}: AttendanceProps & {
  readonly language: Language;
  readonly position: PagePosition | undefined;
  readonly href: (page: number) => string;
  /** What to say when nothing matched; the table is not drawn then. */
  readonly empty: string | undefined;
  readonly children: ReactNode;
}): ReactNode => (
  <section className="work-panel overflow-hidden rounded-2xl border border-border bg-card">
    {empty === undefined ? (
      <div className="overflow-x-auto px-4 pt-4 pb-1">{children}</div>
    ) : (
      <p className="px-5 py-8 text-center text-sm text-muted-foreground">{empty}</p>
    )}
    {position === undefined || position.total === 0 ? null : (
      <PageNumbers t={t} language={language} position={position} href={href} />
    )}
  </section>
);

/** A table head in the views' tinted row. */
export const Head = ({ labels }: { readonly labels: readonly string[] }): ReactNode => (
  <thead>
    <tr className="work-tone-rose">
      {labels.map((label, index) => (
        <th
          key={label === '' ? `blank-${String(index)}` : label}
          className="px-3 py-3 text-start text-sm font-semibold whitespace-nowrap first:rounded-s-lg last:rounded-e-lg"
        >
          {label === '' ? null : label}
        </th>
      ))}
    </tr>
  </thead>
);

export type PillTone = 'green' | 'amber' | 'red' | 'lavender' | 'sky' | 'rose' | 'muted';

/** A state, kind or severity as a soft pill. */
export const Pill = ({
  tone,
  icon,
  children,
}: {
  readonly tone: PillTone;
  readonly icon?: UiIconName | undefined;
  readonly children: ReactNode;
}): ReactNode => (
  <span
    className={`${tone === 'muted' ? 'bg-muted text-muted-foreground' : `work-tone-${tone} text-[var(--work-ink)]`} inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap`}
  >
    {icon === undefined ? null : <UiIcon name={icon} size={14} />}
    {children}
  </span>
);

/** The row's ⋮ menu. */
export const RowMenu = ({
  label,
  links,
}: {
  readonly label: string;
  readonly links: readonly { readonly href: string; readonly label: string }[];
}): ReactNode => (
  <details className="relative inline-block">
    <summary
      aria-label={label}
      className="flex size-9 cursor-pointer list-none items-center justify-center rounded-lg border border-border bg-card hover:bg-muted"
    >
      <UiIcon name="more" size={18} />
    </summary>
    <ul className="absolute end-0 z-10 mt-1 flex min-w-48 flex-col rounded-xl border border-border bg-card p-1 text-sm shadow-lg">
      {links.map((link) => (
        <li key={link.href}>
          <a href={link.href} className="block rounded-lg px-3 py-2 hover:bg-muted">
            {link.label}
          </a>
        </li>
      ))}
    </ul>
  </details>
);

/** The row's main button: filled when something waits for the reader, outlined otherwise. */
export const RowButton = ({
  href,
  label,
  strong,
}: {
  readonly href: string;
  readonly label: string;
  readonly strong: boolean;
}): ReactNode => (
  <a
    href={href}
    className={`inline-flex h-9 items-center rounded-lg px-4 text-sm font-semibold whitespace-nowrap ${
      strong
        ? 'bg-primary text-primary-foreground hover:bg-primary/90'
        : 'border border-primary/40 bg-card text-primary hover:bg-primary/5'
    }`}
  >
    {label}
  </a>
);

/** The row's main button and its ⋮ menu, at the end of every list row. */
export const RowActions = ({
  href,
  label,
  strong,
  menuLabel,
  links,
}: {
  readonly href: string;
  readonly label: string;
  readonly strong: boolean;
  readonly menuLabel: string;
  readonly links: readonly { readonly href: string; readonly label: string }[];
}): ReactNode => (
  <td className="px-3 py-3">
    <span className="flex items-center justify-end gap-2">
      <RowButton href={href} label={label} strong={strong} />
      <RowMenu label={menuLabel} links={links} />
    </span>
  </td>
);

/** A filled button that opens a form. */
export const NewButton = ({
  href,
  label,
}: {
  readonly href: string;
  readonly label: string;
}): ReactNode => (
  <a
    href={href}
    className="inline-flex h-12 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold whitespace-nowrap text-primary-foreground hover:bg-primary/90"
  >
    <UiIcon name="plus" size={18} />
    {label}
  </a>
);
