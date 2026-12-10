import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import type { PersonProfileView } from '@work/people/contracts';

import { changePersonStatus } from '../../../people/actions';
import { uploadPersonPhoto } from '../../../people/person-actions';
import { textIn } from '../../../people/locale';
import { ManagePersonSection, loadManagedJobs } from '../../../people/manage-person';
import {
  AddressesSection,
  ContactsSection,
  EmergencySection,
  NameSection,
  type PersonPageProps,
} from '../../../people/person-profile';
import { apiOutcome } from '../../../shell/api-request';
import { currentJobs } from '../../../shell/choices';
import { AccessState } from '../../../shell/access-state';
import { FlashBanner, FormCard, InlineAction } from '../../../shell/form-kit';
import { PersonAvatar } from '../../../shell/person-avatar';
import { directionOf } from '../../../shell/locale';
import { pageContext, type SearchParameters } from '../../../shell/page-context';
import { holds } from '../../../shell/session-profile';

/**
 * One person (walkthrough 2 Dec, F11): the names on the People register now open this page, where
 * HR keeps the profile up to date — contact details, address, emergency contact and name — and goes
 * to the person's job. Each form shows only to somebody People would accept it from, and People
 * still decides.
 */

interface PageProps {
  readonly params: Promise<{ readonly personId: string }>;
  readonly searchParams: Promise<SearchParameters>;
}

const PersonHeader = ({
  t,
  language,
  profile,
  reader,
  back,
  job,
}: PersonPageProps & { readonly job: string | undefined }): ReactNode => {
  const { person } = profile;
  const personId = person.personId;
  return (
    <header className="flex flex-col gap-2">
      <a
        href={`/people?lang=${language}`}
        className="text-xs text-muted-foreground underline underline-offset-4"
      >
        {t('admin.person.back')}
      </a>
      <div className="flex items-center gap-4">
        <PersonAvatar
          personId={personId}
          photoReference={person.photoDocumentId}
          name={textIn(person.legalName, language)}
          size="lg"
        />
        <h1 className="text-2xl font-semibold">{textIn(person.legalName, language)}</h1>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
        <span>
          {person.personNumber} · {t(`admin.person.status.${person.status}`)}
        </span>
        {person.status === 'draft' && holds(reader, 'people.person.manage') ? (
          <InlineAction
            action={changePersonStatus}
            back={back}
            fields={{ personId, status: 'active', expectedVersion: String(person.version) }}
            label={t('admin.people.activate')}
          />
        ) : null}
        {job === undefined ? null : (
          <a
            href={`/employment/${encodeURIComponent(job)}?lang=${language}`}
            className="underline underline-offset-4"
          >
            {t('admin.person.openJob')}
          </a>
        )}
      </div>
    </header>
  );
};

/** The person's picture (3 Dec 2026), for somebody People lets change the person. */
const PhotoSection = ({ t, profile, reader, back }: PersonPageProps): ReactNode =>
  holds(reader, 'people.person.manage') ? (
    <FormCard
      title={t('admin.person.photo')}
      description={t('admin.person.photoLead')}
      action={uploadPersonPhoto}
      back={back}
      submitLabel={t('admin.person.photoSave')}
    >
      <input type="hidden" name="personId" value={profile.person.personId} />
      <input
        type="file"
        name="photo"
        accept="image/jpeg,image/png"
        required
        aria-label={t('admin.person.photo')}
        className="text-sm file:me-3 file:rounded-md file:border file:border-border file:bg-card file:px-3 file:py-1.5 file:text-sm"
      />
    </FormCard>
  ) : null;

const PersonPage = async ({ params, searchParams }: PageProps): Promise<ReactNode> => {
  const { personId } = await params;
  const context = await pageContext(`/people/${personId}`, searchParams);
  const { language, t, profile: reader } = context;
  const [answer, jobs, managed] = await Promise.all([
    apiOutcome<PersonProfileView>(`/people/${encodeURIComponent(personId)}/profile`),
    currentJobs(),
    loadManagedJobs(personId, reader),
  ]);

  if (answer.kind === 'missing') notFound();
  if (answer.kind !== 'ok') {
    return <AccessState state={answer.kind} language={language} screen={t('admin.nav.people')} />;
  }

  const profile = answer.value;
  const back = `/people/${encodeURIComponent(personId)}?lang=${language}`;
  const props = { t, language, profile, reader, back };

  return (
    <div
      dir={directionOf(language)}
      lang={language}
      className="mx-auto flex max-w-4xl flex-col gap-6 p-8"
    >
      <PersonHeader {...props} job={jobs.get(personId)} />

      <FlashBanner flash={context.flash} language={language} />

      <ManagePersonSection
        t={t}
        language={language}
        personId={personId}
        jobs={managed}
        reader={reader}
      />
      <PhotoSection {...props} />
      <ContactsSection {...props} />
      <AddressesSection {...props} />
      <EmergencySection {...props} />
      <NameSection {...props} />
    </div>
  );
};

export default PersonPage;
