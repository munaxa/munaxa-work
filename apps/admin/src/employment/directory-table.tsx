import type { ReactNode } from 'react';
import { TBody, TD, TH, THead, TR, Table } from '@munaxa/ui';

import { FilterSelect } from '../people/filter-select';
import { formatDate } from '../shell/format';
import type { Language, Translate } from '../shell/locale';
import { StatusPill, type PillTone } from '../shell/page-parts';
import { PersonAvatar } from '../shell/person-avatar';
import { UiIcon } from '../shell/ui-icons';

import type { DirectoryRow } from './directory-data';
import { SORTS, type DirectoryChoices, type DirectoryQuery } from './directory-query';
import { employmentTypeLabel } from './record-summary';

/**
 * The Employment list (owner mockup, 10 Dec 2026): the employment number as a plain tag, the person
 * with their position under it, the department, the status, the type, the start date and a
 * ⋮ menu. Owner's words: clicking the name keeps opening the job, as before; clicking the
 * employment number does nothing.
 */

export interface Translators {
  /** The admin catalogue: `admin.*`. */
  readonly t: Translate;
  /** The Employment module's catalogue: `employment.*`. */
  readonly employment: Translate;
  readonly language: Language;
}

const STATUS_TONE: Readonly<Record<string, PillTone>> = {
  active: 'success',
  draft: 'warning',
  pending_approval: 'warning',
  suspended: 'danger',
};

/** The job's own page, carrying the reader's language and the date the list was resolved at. */
export const recordHref = (
  employmentId: string,
  language: Language,
  asOf: string | undefined,
): string =>
  `/employment/${encodeURIComponent(employmentId)}?lang=${language}${asOf === undefined ? '' : `&asOf=${asOf}`}`;

/** The search box: name, employee number or employment number. */
const SearchField = ({
  t,
  q,
}: {
  readonly t: Translate;
  readonly q: string | undefined;
}): ReactNode => (
  <label className="flex h-12 min-w-64 flex-[2] items-center gap-3 rounded-xl border border-border bg-card px-4 shadow-xs focus-within:ring-2 focus-within:ring-ring">
    <UiIcon name="search" className="shrink-0 text-muted-foreground" />
    <span className="sr-only">{t('admin.employment.search')}</span>
    <input
      type="search"
      name="q"
      defaultValue={q ?? ''}
      placeholder={t('admin.employment.searchPlaceholder')}
      className="h-full w-full bg-transparent text-sm focus:outline-none"
    />
  </label>
);

const searchLabels = (
  t: (key: string) => string,
): { readonly searchLabel: string; readonly emptyLabel: string } => ({
  searchLabel: t('admin.people.filterSearch'),
  emptyLabel: t('admin.people.filterEmpty'),
});

export const DirectorySearch = ({
  t,
  employment,
  language,
  query,
  choices,
  asOf,
}: Translators & {
  readonly query: DirectoryQuery;
  readonly choices: DirectoryChoices;
  readonly asOf: string | undefined;
}): ReactNode => (
  <form
    method="get"
    action="/employment"
    role="search"
    className="flex flex-wrap items-center gap-3"
  >
    <input type="hidden" name="lang" value={language} />
    {asOf === undefined ? null : <input type="hidden" name="asOf" value={asOf} />}
    <SearchField t={t} q={query.q} />
    <FilterSelect
      name="status"
      label={t('admin.employment.statusFilter')}
      allLabel={t('admin.employment.allStatuses')}
      value={query.status}
      options={choices.statuses.map((status) => ({
        value: status,
        label: employment(`employment.status.${status}`),
      }))}
      {...searchLabels(t)}
      icon={<UiIcon name="users" />}
    />
    <FilterSelect
      name="type"
      label={t('admin.employment.typeFilter')}
      allLabel={t('admin.employment.allTypes')}
      value={query.type}
      options={choices.types.map((code) => ({ value: code, label: employmentTypeLabel(t, code) }))}
      {...searchLabels(t)}
      icon={<UiIcon name="tag" />}
    />
    <FilterSelect
      name="sort"
      label={t('admin.employment.sortBy')}
      allLabel={t('admin.employment.sort.name-asc')}
      value={query.sort === 'name-asc' ? undefined : query.sort}
      options={SORTS.filter((sort) => sort !== 'name-asc').map((sort) => ({
        value: sort,
        label: t(`admin.employment.sort.${sort}`),
      }))}
      {...searchLabels(t)}
      icon={<UiIcon name="sort" />}
    />
    <button type="submit" className="sr-only">
      {t('admin.employment.search')}
    </button>
  </form>
);

/** The row's ⋮ menu: the job's own page, and the person's. */
const RowMenu = ({
  t,
  language,
  row,
  href,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly row: DirectoryRow;
  readonly href: string;
}): ReactNode => {
  const links = [
    { key: 'job', href, label: t('admin.employment.openJob') },
    {
      key: 'person',
      href: `/people/${encodeURIComponent(row.personId)}?lang=${language}`,
      label: t('admin.employment.openProfile'),
    },
  ];
  return (
    <details className="relative inline-block">
      <summary
        aria-label={`${t('admin.employment.actions')}: ${row.name ?? row.employmentNumber}`}
        className="flex size-9 cursor-pointer list-none items-center justify-center rounded-lg border border-border bg-card hover:bg-muted"
      >
        <UiIcon name="more" size={18} />
      </summary>
      <ul className="absolute end-0 z-10 mt-1 flex min-w-44 flex-col rounded-xl border border-border bg-card p-1 text-sm shadow-lg">
        {links.map((link) => (
          <li key={link.key}>
            <a href={link.href} className="block rounded-lg px-3 py-2 hover:bg-muted">
              {link.label}
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
};

/** The person: initials, the name that opens the job, and the position under it. */
const PersonCell = ({
  row,
  href,
}: {
  readonly row: DirectoryRow;
  readonly href: string;
}): ReactNode => (
  <div className="flex items-center gap-3">
    <PersonAvatar personId={row.personId} photoReference={undefined} name={row.name} />
    <div className="flex min-w-0 flex-col">
      <a href={href} className="truncate font-semibold hover:underline hover:underline-offset-4">
        {row.name ?? '—'}
      </a>
      <span className="truncate text-xs text-muted-foreground">{row.position ?? '—'}</span>
    </div>
  </div>
);

const DirectoryRowView = ({
  t,
  employment,
  language,
  row,
  asOf,
}: Translators & { readonly row: DirectoryRow; readonly asOf: string | undefined }): ReactNode => {
  const href = recordHref(row.employmentId, language, asOf);
  return (
    <TR>
      <TD>
        {/* Owner, 10 Dec 2026: the number is a tag to read, not a way in. */}
        <bdi className="work-number-tag inline-flex rounded-lg border px-2.5 py-1 text-xs font-semibold whitespace-nowrap">
          {row.employmentNumber}
        </bdi>
      </TD>
      <TD>
        <PersonCell row={row} href={href} />
      </TD>
      <TD>
        <span>{row.department ?? '—'}</span>
      </TD>
      <TD>
        <StatusPill tone={STATUS_TONE[row.status] ?? 'muted'}>
          {employment(`employment.status.${row.status}`)}
        </StatusPill>
      </TD>
      <TD>
        <bdi>{employmentTypeLabel(t, row.typeCode)}</bdi>
      </TD>
      <TD>
        <bdi className="whitespace-nowrap">{formatDate(row.startDate, language)}</bdi>
      </TD>
      <TD className="text-end">
        <RowMenu t={t} language={language} row={row} href={href} />
      </TD>
    </TR>
  );
};

export const DirectoryTable = ({
  rows,
  asOf,
  footer,
  ...translators
}: Translators & {
  readonly rows: readonly DirectoryRow[];
  readonly asOf: string | undefined;
  readonly footer: ReactNode;
}): ReactNode => {
  const { t } = translators;
  return (
    <div className="work-panel overflow-visible rounded-2xl border border-border bg-card [&_table]:border-0">
      <Table>
        <THead>
          <TR>
            <TH>{t('admin.employment.employmentNumber')}</TH>
            <TH>{t('admin.employment.person')}</TH>
            <TH>{t('admin.employment.department')}</TH>
            <TH>{t('admin.employment.statusFilter')}</TH>
            <TH>{t('admin.employment.typeFilter')}</TH>
            <TH>{t('admin.employment.startDate')}</TH>
            <TH className="text-end">
              <span className="sr-only">{t('admin.employment.actions')}</span>
            </TH>
          </TR>
        </THead>
        <TBody>
          {rows.map((row) => (
            <DirectoryRowView key={row.employmentId} {...translators} row={row} asOf={asOf} />
          ))}
        </TBody>
      </Table>
      {footer}
    </div>
  );
};
