import type { ReactNode } from 'react';
import type { DuplicateCandidateView, PersonView } from '@work/people/contracts';

import { changePersonStatus } from '../../people/actions';
import { loadRegister } from '../../people/api';
import { directionOf, textIn, translator } from '../../people/locale';
import type { Language, Translate } from '../../shell/locale';
import { BoundariesSection, DuplicatesSection } from '../../people/sections';
import { loadEmployeeJobs, matches } from '../../people/employee-jobs';
import { filterChoices, passes, type EmployeeRow } from '../../people/employee-filters';
import { EmployeeSearch, EmployeeTable, type EmployeeQuery } from '../../people/employee-table';
import { PageHeading } from '../../shell/page-parts';
import { UiIcon } from '../../shell/ui-icons';
import { AccessState } from '../../shell/access-state';
import { FlashBanner, InlineAction } from '../../shell/form-kit';
import { pageContext, type SearchParameters } from '../../shell/page-context';
import { holds } from '../../shell/session-profile';

/**
 * The people administration screen.
 *
 * Presentation only: it consumes the module's published contracts and the API, and holds no
 * business logic of its own — no rule about who may see a date of birth, no idea what makes two
 * records a duplicate. Those live in the domain and the application service, and a screen that
 * reimplemented the redaction would be a second, weaker answer to a question the API already
 * decided.
 *
 * **It can now change things (C-2).** An HR officer adds a person from here (`/people/new`),
 * activates a draft record once its details are right (L-7: a new record starts as a draft, which
 * the screen now explains and offers to activate), and goes on to give the person a job. Each name
 * opens the person's own page (F11), where their contact details, address, emergency contact and
 * name are kept up to date; somebody who already has a job opens it instead of being offered another. Each control
 * appears only for somebody whose permissions the API would accept, and the API still decides.
 *
 * **`?asOf=`** renders the register as at a date. A person's legal name has a history, so "who is
 * this person" is a question about a date rather than about now (ADR-0037).
 *
 * **`?lang=ar`** switches language *and* direction together.
 *
 * **Nothing sensitive is on it.** No date of birth, no identifier — not even the masked form — and
 * no note. A register listing is a screen somebody leaves open on a shared desk.
 */

interface PageProps {
  readonly searchParams: Promise<SearchParameters>;
}

/** The row's ⋮ menu: open the person, and give them a job or open the one they have. */
const RowMenu = ({
  t,
  language,
  person,
  canEmploy,
  job,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly person: PersonView;
  readonly canEmploy: boolean;
  readonly job: string | undefined;
}): ReactNode => {
  const employable = person.status !== 'archived' && person.status !== 'merged';
  const id = encodeURIComponent(person.personId);
  const links = [
    { key: 'open', href: `/people/${id}?lang=${language}`, label: t('admin.people.openProfile') },
    ...(job !== undefined
      ? [
          {
            key: 'job',
            href: `/employment/${encodeURIComponent(job)}?lang=${language}`,
            label: t('admin.people.openJob'),
          },
        ]
      : canEmploy && employable
        ? [
            {
              key: 'job',
              href: `/employment/new?personId=${id}&lang=${language}`,
              label: t('admin.people.giveJob'),
            },
          ]
        : []),
  ];
  return (
    <details className="relative">
      <summary
        aria-label={`${t('admin.people.actions')}: ${textIn(person.legalName, language)}`}
        className="flex size-9 cursor-pointer list-none items-center justify-center rounded-lg border border-border bg-card hover:bg-muted"
      >
        <UiIcon name="more" size={18} />
      </summary>
      <ul className="absolute end-0 top-11 z-20 flex w-48 flex-col gap-0.5 rounded-xl border border-border bg-card p-1.5 text-sm shadow-xl">
        {links.map((link) => (
          <li key={link.key}>
            <a className="work-menu-link" href={link.href}>
              {link.label}
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
};

/** What can be done to one person from the register: activate a draft (L-7), and the ⋮ menu. */
const PersonActions = ({
  t,
  language,
  back,
  person,
  canManage,
  canEmploy,
  job,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
  readonly person: PersonView;
  readonly canManage: boolean;
  readonly canEmploy: boolean;
  /** The person's current job, when they have one: the register opens it rather than offering another. */
  readonly job: string | undefined;
}): ReactNode => (
  <div className="flex items-center justify-end gap-2">
    {canManage && person.status === 'draft' ? (
      <InlineAction
        action={changePersonStatus}
        back={back}
        fields={{
          personId: person.personId,
          status: 'active',
          expectedVersion: String(person.version),
        }}
        label={t('admin.people.activate')}
      />
    ) : null}
    <RowMenu t={t} language={language} person={person} canEmploy={canEmploy} job={job} />
  </div>
);

/** The list's heading: its total, "Add a person" and "New employee" (3 Dec 2026). */
const PeopleHeader = ({
  t,
  language,
  total,
  canManage,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly total: number | undefined;
  readonly canManage: boolean;
}): ReactNode => (
  <PageHeading
    icon="users"
    title={t('admin.people.title')}
    lead={t('admin.people.lead')}
    actions={
      <>
        {total === undefined ? null : (
          <span className="work-tone-rose flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold">
            <UiIcon name="users" size={18} />
            {t('admin.people.total')}: <bdi>{total}</bdi>
          </span>
        )}
        {canManage ? (
          <>
            <a
              href={`/people/new?lang=${language}`}
              className="flex h-11 items-center gap-2 rounded-xl border border-primary/50 bg-card px-4 text-sm font-semibold text-primary hover:bg-primary/5"
            >
              <UiIcon name="userPlus" size={18} />
              {t('admin.people.add')}
            </a>
            <a
              href={`/people/hire?lang=${language}`}
              className="flex h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm hover:bg-primary/90"
            >
              <UiIcon name="plus" size={18} />
              {t('admin.hire.add')}
            </a>
          </>
        ) : null}
      </>
    }
  />
);

/** The list with its search and filters, and the two panels under it. */
const Register = ({
  admin,
  people,
  language,
  query,
  rows,
  duplicates,
  actionsFor,
}: {
  readonly admin: Translate;
  readonly people: Translate;
  readonly language: Language;
  readonly query: EmployeeQuery;
  readonly rows: readonly EmployeeRow[];
  readonly duplicates: readonly DuplicateCandidateView[];
  readonly actionsFor: (person: PersonView) => ReactNode;
}): ReactNode => (
  <>
    <EmployeeSearch
      t={admin}
      people={people}
      language={language}
      query={query}
      choices={filterChoices(rows, language)}
    />
    <EmployeeTable
      t={admin}
      people={people}
      language={language}
      rows={rows.filter(
        (row) =>
          matches(row.person, row.job, query.q) && passes(row, query.department, query.status),
      )}
      actionsFor={actionsFor}
    />
    <div className="grid gap-6 lg:grid-cols-2">
      <DuplicatesSection t={people} duplicates={duplicates} />
      <BoundariesSection t={people} title={admin('admin.people.aboutRecords')} />
    </div>
  </>
);

const PeoplePage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/people', searchParams);
  const { language, t: admin, profile, back } = context;
  const asOf = context.parameter('asOf');
  const t = translator(language);
  const query = {
    q: context.parameter('q'),
    department: context.parameter('department'),
    status: context.parameter('status'),
  };
  const [register, jobs] = await Promise.all([loadRegister(asOf), loadEmployeeJobs(language)]);
  const canManage = holds(profile, 'people.person.manage');
  const canEmploy = holds(profile, 'employment.employment.manage');

  const can = { t: admin, language, back, canManage, canEmploy };
  const actionsFor = (person: PersonView): ReactNode => (
    <PersonActions {...can} person={person} job={jobs.get(person.personId)?.employmentId} />
  );
  const all =
    register.state === 'ok'
      ? register.people.map((person) => ({ person, job: jobs.get(person.personId) }))
      : [];

  return (
    <div
      dir={directionOf(language)}
      lang={language}
      className="mx-auto flex w-full max-w-[96rem] flex-col gap-6 p-6 md:p-8"
    >
      <PeopleHeader
        t={admin}
        language={language}
        total={register.state === 'ok' ? register.people.length : undefined}
        canManage={canManage}
      />

      <FlashBanner flash={context.flash} language={language} />

      {register.state === 'ok' ? (
        <Register
          admin={admin}
          people={t}
          language={language}
          query={query}
          rows={all}
          duplicates={register.duplicates}
          actionsFor={actionsFor}
        />
      ) : (
        <AccessState
          state={register.state}
          language={language}
          screen={admin('admin.nav.people')}
        />
      )}
    </div>
  );
};

export default PeoplePage;
