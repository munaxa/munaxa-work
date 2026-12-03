import type { ReactNode } from 'react';
import type { PersonView } from '@work/people/contracts';

import { changePersonStatus } from '../../people/actions';
import { loadRegister } from '../../people/api';
import { directionOf, translator } from '../../people/locale';
import type { Language, Translate } from '../../shell/locale';
import { BoundariesSection, DuplicatesSection } from '../../people/sections';
import { loadEmployeeJobs, matches } from '../../people/employee-jobs';
import { EmployeeSearch, EmployeeTable } from '../../people/employee-table';
import { AccessState } from '../../shell/access-state';
import { HeaderLinks } from '../../shell/header-links';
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

/** What can be done to one person from the register: activate a draft (L-7), give them a job. */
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
}): ReactNode => {
  const draft = person.status === 'draft';
  const employable = person.status !== 'archived' && person.status !== 'merged';
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {canManage && draft ? (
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
      <a
        className="text-sm underline underline-offset-4"
        href={`/people/${encodeURIComponent(person.personId)}?lang=${language}`}
      >
        {t('admin.people.openProfile')}
      </a>
      {job === undefined && canEmploy && employable ? (
        <a
          className="text-sm underline underline-offset-4"
          href={`/employment/new?personId=${encodeURIComponent(person.personId)}&lang=${language}`}
        >
          {t('admin.people.giveJob')}
        </a>
      ) : null}
    </div>
  );
};

/** The list's title, its search, "New employee" and "Add a person" (3 Dec 2026). */
const PeopleHeader = ({
  t,
  language,
  query,
  canManage,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly query: string | undefined;
  readonly canManage: boolean;
}): ReactNode => (
  <header className="flex flex-wrap items-start justify-between gap-4">
    <div className="flex flex-col gap-1">
      <h1 className="text-2xl font-semibold">{t('admin.nav.people')}</h1>
      <p className="text-sm opacity-80">{t('admin.people.lead')}</p>
    </div>
    <EmployeeSearch t={t} language={language} query={query} />
    <HeaderLinks
      links={[
        canManage && {
          href: `/people/hire?lang=${language}`,
          label: t('admin.hire.add'),
          primary: true,
        },
        canManage && { href: `/people/new?lang=${language}`, label: t('admin.people.add') },
      ]}
    />
  </header>
);

const PeoplePage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/people', searchParams);
  const { language, t: admin, profile, back } = context;
  const asOf = context.parameter('asOf');
  const t = translator(language);
  const query = context.parameter('q');
  const [register, jobs] = await Promise.all([loadRegister(asOf), loadEmployeeJobs(language)]);
  const canManage = holds(profile, 'people.person.manage');
  const canEmploy = holds(profile, 'employment.employment.manage');

  const can = { t: admin, language, back, canManage, canEmploy };
  const actionsFor = (person: PersonView): ReactNode => (
    <PersonActions {...can} person={person} job={jobs.get(person.personId)?.employmentId} />
  );

  return (
    <div
      dir={directionOf(language)}
      lang={language}
      className="mx-auto flex max-w-6xl flex-col gap-6 p-8"
    >
      <PeopleHeader t={admin} language={language} query={query} canManage={canManage} />

      <FlashBanner flash={context.flash} language={language} />

      {register.state === 'ok' ? (
        <>
          <EmployeeTable
            t={admin}
            people={t}
            language={language}
            total={register.people.length}
            rows={register.people
              .map((person) => ({ person, job: jobs.get(person.personId) }))
              .filter(({ person, job }) => matches(person, job, query))}
            actionsFor={actionsFor}
          />
          <DuplicatesSection t={t} duplicates={register.duplicates} />
          <BoundariesSection t={t} />
        </>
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
