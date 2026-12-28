import type { ReactNode } from 'react';
import { TBody, TD, TH, THead, TR, Table } from '@munaxa/ui';
import type { PersonView } from '@work/people/contracts';

import { formatDate } from '../shell/format';
import type { Language, Translate } from '../shell/locale';
import { StatusPill, type PillTone } from '../shell/page-parts';
import { PersonAvatar } from '../shell/person-avatar';
import { UiIcon } from '../shell/ui-icons';

import type { EmployeeJob } from './employee-jobs';
import { rowStatus, type EmployeeRow, type FilterChoices } from './employee-filters';
import { FilterSelect } from './filter-select';
import { textIn } from './locale';

/**
 * The Employees list (owner mockup, 10 Dec 2026; first built 3 Dec): a photo or initials, the name
 * with the employee number under it, the job (position, with the department under it), the start
 * date, the status and the actions. Above it, a search over name and number and the Department and
 * Status filters. Nothing sensitive: no identifier, no date of birth, no contact detail, because a
 * list is a screen somebody leaves open on a shared desk.
 *
 * The mockup put a position under a "Department" heading and a company name where a department
 * goes; here each column says what it holds and the department is the job's own unit.
 */

const STATUS_TONE: Readonly<Record<string, PillTone>> = {
  active: 'success',
  draft: 'warning',
};

/** A status's words: "Left" for an ended job, otherwise People's own word for the record. */
export const statusLabel = (t: Translate, people: Translate, status: string): string =>
  status === 'left' ? t('admin.people.jobEnded') : people(`people.status.${status}`);

export interface EmployeeQuery {
  readonly q: string | undefined;
  readonly department: string | undefined;
  readonly status: string | undefined;
  readonly grade?: string | undefined;
}

/** The Grade filter (owner, 28 Dec 2026), shown once somebody in the list has a grade. */
const GradeFilter = ({
  t,
  grades,
  value,
}: {
  readonly t: Translate;
  readonly grades: readonly string[];
  readonly value: string | undefined;
}): ReactNode =>
  grades.length === 0 ? null : (
    <FilterSelect
      name="grade"
      label={t('admin.grades.grade')}
      allLabel={t('admin.grades.allGrades')}
      value={value}
      options={grades.map((name) => ({ value: name, label: name }))}
      icon={<UiIcon name="tag" />}
      searchLabel={t('admin.people.filterSearch')}
      emptyLabel={t('admin.people.filterEmpty')}
    />
  );

/** The search and the two filters above the list: an ordinary GET form, so the address says what was chosen. */
export const EmployeeSearch = ({
  t,
  people,
  language,
  query,
  choices,
}: {
  readonly t: Translate;
  readonly people: Translate;
  readonly language: Language;
  readonly query: EmployeeQuery;
  readonly choices: FilterChoices;
}): ReactNode => (
  <form method="get" action="/people" role="search" className="flex flex-wrap items-center gap-3">
    <input type="hidden" name="lang" value={language} />
    <label className="flex h-12 min-w-64 flex-[2] items-center gap-3 rounded-xl border border-border bg-card px-4 shadow-xs focus-within:ring-2 focus-within:ring-ring">
      <UiIcon name="search" className="shrink-0 text-muted-foreground" />
      <span className="sr-only">{t('admin.people.search')}</span>
      <input
        type="search"
        name="q"
        defaultValue={query.q ?? ''}
        placeholder={t('admin.people.searchPlaceholder')}
        className="h-full w-full bg-transparent text-sm focus:outline-none"
      />
    </label>
    <FilterSelect
      name="department"
      label={t('admin.people.department')}
      allLabel={t('admin.people.allDepartments')}
      value={query.department}
      options={choices.departments.map((name) => ({ value: name, label: name }))}
      icon={<UiIcon name="building" />}
      searchLabel={t('admin.people.filterSearch')}
      emptyLabel={t('admin.people.filterEmpty')}
    />
    <FilterSelect
      name="status"
      label={t('admin.people.status')}
      allLabel={t('admin.people.allStatuses')}
      value={query.status}
      options={choices.statuses.map((status) => ({
        value: status,
        label: statusLabel(t, people, status),
      }))}
      icon={<UiIcon name="layers" />}
      searchLabel={t('admin.people.filterSearch')}
      emptyLabel={t('admin.people.filterEmpty')}
    />
    <GradeFilter t={t} grades={choices.grades} value={query.grade} />
    <button type="submit" className="sr-only">
      {t('admin.people.search')}
    </button>
  </form>
);

const EmployeeCell = ({
  language,
  person,
  job,
}: {
  readonly language: Language;
  readonly person: PersonView;
  readonly job: EmployeeJob | undefined;
}): ReactNode => {
  const name = textIn(person.legalName, language);
  // The name is the way into the profile (owner, 3 Dec 2026): no separate "Open profile" link.
  const href = `/people/${encodeURIComponent(person.personId)}?lang=${language}`;
  return (
    <div className="flex items-center gap-3">
      <PersonAvatar
        personId={person.personId}
        photoReference={person.photoDocumentId}
        name={name}
      />
      <div className="flex min-w-0 flex-col">
        <a href={href} className="truncate font-semibold hover:underline hover:underline-offset-4">
          {name}
        </a>
        <bdi className="truncate text-xs text-muted-foreground">{job?.employmentNumber ?? ''}</bdi>
      </div>
    </div>
  );
};

/** The job: the position, and the department it sits in under it. */
const JobCell = ({ job }: { readonly job: EmployeeJob | undefined }): ReactNode => {
  const first = job?.position ?? job?.department;
  if (first === undefined) return <span className="text-muted-foreground">—</span>;
  return (
    <div className="flex min-w-0 flex-col">
      <span className="truncate font-semibold">{first}</span>
      {job?.position === undefined || job.department === undefined ? null : (
        <span className="truncate text-xs text-muted-foreground">{job.department}</span>
      )}
    </div>
  );
};

const EmployeeRowView = ({
  t,
  people,
  language,
  row,
  actions,
}: {
  readonly t: Translate;
  readonly people: Translate;
  readonly language: Language;
  readonly row: EmployeeRow;
  readonly actions: ReactNode;
}): ReactNode => {
  const status = rowStatus(row);
  return (
    <TR>
      <TD>
        <EmployeeCell language={language} person={row.person} job={row.job} />
      </TD>
      <TD>
        <JobCell job={row.job} />
      </TD>
      <TD>
        {row.job?.grade === undefined ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          <StatusPill tone="muted">
            <bdi>{row.job.grade}</bdi>
          </StatusPill>
        )}
      </TD>
      <TD>
        <bdi>{row.job === undefined ? '—' : formatDate(row.job.startDate, language)}</bdi>
      </TD>
      <TD>
        <StatusPill tone={STATUS_TONE[status] ?? 'muted'}>
          {statusLabel(t, people, status)}
        </StatusPill>
      </TD>
      <TD>{actions}</TD>
    </TR>
  );
};

export const EmployeeTable = ({
  t,
  people,
  language,
  rows,
  actionsFor,
}: {
  readonly t: Translate;
  readonly people: Translate;
  readonly language: Language;
  readonly rows: readonly EmployeeRow[];
  readonly actionsFor: (person: PersonView) => ReactNode;
}): ReactNode =>
  rows.length === 0 ? (
    <p className="work-panel rounded-2xl border border-border bg-card px-5 py-8 text-center text-sm text-muted-foreground">
      {t('admin.people.noMatch')}
    </p>
  ) : (
    <div className="work-panel overflow-hidden rounded-2xl border border-border bg-card [&_table]:border-0">
      <Table>
        <THead>
          <TR>
            <TH>{t('admin.people.employee')}</TH>
            <TH>{t('admin.people.job')}</TH>
            <TH>{t('admin.grades.grade')}</TH>
            <TH>{t('admin.people.started')}</TH>
            <TH>{t('admin.people.status')}</TH>
            <TH className="text-end">{t('admin.people.actions')}</TH>
          </TR>
        </THead>
        <TBody>
          {rows.map((row) => (
            <EmployeeRowView
              key={row.person.personId}
              t={t}
              people={people}
              language={language}
              row={row}
              actions={actionsFor(row.person)}
            />
          ))}
        </TBody>
      </Table>
    </div>
  );
