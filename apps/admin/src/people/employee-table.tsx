import type { ReactNode } from 'react';
import { Badge, Card, TBody, TD, TH, THead, TR, Table } from '@munaxa/ui';
import type { PersonView } from '@work/people/contracts';

import { formatDate } from '../shell/format';
import type { Language, Translate } from '../shell/locale';
import { PersonAvatar } from '../shell/person-avatar';

import type { EmployeeJob } from './employee-jobs';
import { textIn } from './locale';

/**
 * The Employees list (owner request 3 Dec 2026, from a reference screenshot; ideas only): a photo,
 * "Name, employee number" with the position beneath, then the department, the start date and the
 * status, and a search over name and number above it. Nothing sensitive: no identifier, no date of
 * birth, no contact detail, because a list is a screen somebody leaves open on a shared desk.
 */

const STATUS_TONE: Readonly<Record<string, 'success' | 'warning' | 'muted'>> = {
  active: 'success',
  draft: 'warning',
};

/** The search above the list: an ordinary GET form, so the address says what was searched. */
export const EmployeeSearch = ({
  t,
  language,
  query,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly query: string | undefined;
}): ReactNode => (
  <form method="get" action="/people" role="search" className="flex w-full max-w-sm gap-2">
    <input type="hidden" name="lang" value={language} />
    <input
      type="search"
      name="q"
      defaultValue={query ?? ''}
      placeholder={t('admin.people.searchPlaceholder')}
      aria-label={t('admin.people.search')}
      className="h-9 w-full rounded-xl border border-border bg-card px-3 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    />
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
  const href =
    job === undefined
      ? `/people/${encodeURIComponent(person.personId)}?lang=${language}`
      : `/employment/${encodeURIComponent(job.employmentId)}?lang=${language}`;
  return (
    <div className="flex items-center gap-3">
      <PersonAvatar
        personId={person.personId}
        photoReference={person.photoDocumentId}
        name={name}
      />
      <div className="flex min-w-0 flex-col">
        <a href={href} className="truncate font-medium hover:underline hover:underline-offset-4">
          {name}, <bdi>{job?.employmentNumber ?? person.personNumber}</bdi>
        </a>
        <span className="truncate text-xs text-muted-foreground">
          {job?.position ?? <bdi>{person.personNumber}</bdi>}
        </span>
      </div>
    </div>
  );
};

const EmployeeRow = ({
  t,
  people,
  language,
  person,
  job,
  actions,
}: {
  readonly t: Translate;
  readonly people: Translate;
  readonly language: Language;
  readonly person: PersonView;
  readonly job: EmployeeJob | undefined;
  readonly actions: ReactNode;
}): ReactNode => (
  <TR>
    <TD>
      <EmployeeCell language={language} person={person} job={job} />
    </TD>
    <TD>{job?.department ?? '—'}</TD>
    <TD>
      <bdi>{job === undefined ? '—' : formatDate(job.startDate, language)}</bdi>
    </TD>
    <TD>
      <Badge tone={job?.ended === true ? 'muted' : (STATUS_TONE[person.status] ?? 'muted')}>
        {job?.ended === true
          ? t('admin.people.jobEnded')
          : people(`people.status.${person.status}`)}
      </Badge>
    </TD>
    <TD>{actions}</TD>
  </TR>
);

export const EmployeeTable = ({
  t,
  people,
  language,
  rows,
  total,
  actionsFor,
}: {
  readonly t: Translate;
  readonly people: Translate;
  readonly language: Language;
  readonly rows: readonly { readonly person: PersonView; readonly job: EmployeeJob | undefined }[];
  readonly total: number;
  readonly actionsFor: (person: PersonView) => ReactNode;
}): ReactNode => (
  <Card className="flex flex-col gap-3 p-0">
    <p className="px-4 pt-4 text-sm text-muted-foreground">
      {t('admin.people.total')}: <bdi className="font-semibold text-foreground">{total}</bdi>
      {rows.length === total ? null : (
        <>
          {' · '}
          {t('admin.people.shown')}: <bdi>{rows.length}</bdi>
        </>
      )}
    </p>
    {rows.length === 0 ? (
      <p className="px-4 pb-4 text-sm text-muted-foreground">{t('admin.people.noMatch')}</p>
    ) : (
      <Table>
        <THead>
          <TR>
            <TH>{t('admin.people.employee')}</TH>
            <TH>{t('admin.people.department')}</TH>
            <TH>{t('admin.people.started')}</TH>
            <TH>{t('admin.people.status')}</TH>
            <TH>
              <span className="sr-only">{t('admin.people.actions')}</span>
            </TH>
          </TR>
        </THead>
        <TBody>
          {rows.map(({ person, job }) => (
            <EmployeeRow
              key={person.personId}
              t={t}
              people={people}
              language={language}
              person={person}
              job={job}
              actions={actionsFor(person)}
            />
          ))}
        </TBody>
      </Table>
    )}
  </Card>
);
