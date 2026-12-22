import type { ReactNode } from 'react';
import { Button } from '@munaxa/ui';
import type { PersonContactView, PersonProfileView } from '@work/people/contracts';

import { InlineAction } from '../shell/form-kit';
import { formatDate } from '../shell/format';
import type { Language, Translate } from '../shell/locale';
import { StatusPill, type PillTone } from '../shell/page-parts';
import { BUTTON_OUTLINE } from '../shell/page-tabs';
import { PersonAvatar } from '../shell/person-avatar';
import { holds, type SessionProfile } from '../shell/session-profile';
import { UiIcon } from '../shell/ui-icons';

import { changePersonStatus } from './actions';
import type { EmployeeJob } from './employee-jobs';
import { textIn } from './locale';
import { uploadPersonPhoto } from './person-actions';

/**
 * The person's profile card (owner pick 16 Dec 2026, design B "Side profile card", without the
 * section bar): the picture large, with a camera button to change it, the name, the job and its
 * department, the state, the numbers HR quotes, and the way to their access. Since 22 Dec 2026
 * (one employee page) it has no person number and no "Open their job": the job is a tab here.
 */

const TONE: Readonly<Record<string, PillTone>> = {
  active: 'success',
  draft: 'warning',
  archived: 'muted',
  merged: 'muted',
};

/** The work e-mail in force, else none. */
const workEmailOf = (contacts: readonly PersonContactView[] | undefined): string | undefined =>
  (contacts ?? []).find(
    (contact) =>
      contact.effectiveTo === undefined &&
      contact.channel === 'email' &&
      contact.purpose === 'work',
  )?.value;

/** The main phone: the main mobile or phone, else the first one. */
const mainPhoneOf = (contacts: readonly PersonContactView[] | undefined): string | undefined => {
  const phones = (contacts ?? []).filter(
    (contact) =>
      contact.effectiveTo === undefined &&
      (contact.channel === 'mobile' || contact.channel === 'phone'),
  );
  return (phones.find((contact) => contact.isPrimary) ?? phones[0])?.value;
};

const Fact = ({
  label,
  value,
  ltr = true,
}: {
  readonly label: string;
  readonly value: string | undefined;
  /** Numbers read left to right in Arabic too; a date keeps the reader's own order. */
  readonly ltr?: boolean;
}): ReactNode =>
  value === undefined || value === '' ? null : (
    <div className="flex items-center justify-between gap-3 border-t border-border py-3 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-semibold">{ltr ? <bdi dir="ltr">{value}</bdi> : <bdi>{value}</bdi>}</dd>
    </div>
  );

/** The upload form, opened by the camera button, for somebody People lets change the person. */
const PhotoForm = ({
  t,
  personId,
  back,
}: {
  readonly t: Translate;
  readonly personId: string;
  readonly back: string;
}): ReactNode => (
  <form
    id="photo"
    action={uploadPersonPhoto}
    className="flex scroll-mt-24 flex-col gap-3 rounded-xl border border-border bg-muted/40 p-4 text-start"
  >
    <input type="hidden" name="back" value={back} />
    <input type="hidden" name="personId" value={personId} />
    <p className="text-xs text-muted-foreground">{t('admin.person.photoLead')}</p>
    <input
      type="file"
      name="photo"
      accept="image/jpeg,image/png"
      required
      aria-label={t('admin.person.photo')}
      className="text-sm file:me-3 file:rounded-md file:border file:border-border file:bg-card file:px-3 file:py-1.5 file:text-sm"
    />
    <div className="flex flex-wrap gap-2">
      <Button type="submit">{t('admin.person.photoSave')}</Button>
      <a href={back} className={BUTTON_OUTLINE}>
        {t('admin.person.card.cancel')}
      </a>
    </div>
  </form>
);

interface CardProps {
  readonly t: Translate;
  readonly language: Language;
  readonly profile: PersonProfileView;
  readonly reader: SessionProfile | undefined;
  readonly back: string;
  /** The job they hold now (or their last one), with its position and department. */
  readonly job: EmployeeJob | undefined;
  /** Roles and access for the login of that job, when the reader may see logins. */
  readonly rolesHref: string | undefined;
  /** The form the page was opened with (`?add=`), if any. */
  readonly adding?: string | undefined;
}

/** The picture, large, with the camera button for somebody who may change it. */
const Picture = ({
  t,
  profile,
  back,
  name,
  canManage,
}: Pick<CardProps, 't' | 'profile' | 'back'> & {
  readonly name: string;
  readonly canManage: boolean;
}): ReactNode => (
  <div className="relative">
    <PersonAvatar
      personId={profile.person.personId}
      photoReference={profile.person.photoDocumentId}
      name={name}
      size="xl"
    />
    {canManage ? (
      <a
        href={`${back}&add=photo#photo`}
        title={t('admin.person.card.changePhoto')}
        aria-label={t('admin.person.card.changePhoto')}
        className="absolute end-1 bottom-1 grid size-10 place-items-center rounded-full border-4 border-card bg-[#5b1a2b] text-white hover:bg-[#3b0d22]"
      >
        <UiIcon name="camera" size={16} />
      </a>
    ) : null}
  </div>
);

/** The numbers HR quotes, and the main phone. */
const Facts = ({ t, language, profile, job }: CardProps): ReactNode => (
  <dl className="mt-3 w-full text-start">
    <Fact label={t('admin.person.card.employeeNumber')} value={job?.employmentNumber} />
    <Fact
      label={t('admin.person.card.started')}
      value={job === undefined ? undefined : formatDate(job.startDate, language)}
      ltr={false}
    />
    <Fact label={t('admin.person.card.mainPhone')} value={mainPhoneOf(profile.contacts)} />
    <Fact label={t('admin.person.card.workEmail')} value={workEmailOf(profile.contacts)} />
  </dl>
);

/** Activate (a new person) and Roles and access. Their job is on this same page (22 Dec 2026). */
const Ways = ({
  t,
  profile,
  back,
  rolesHref,
  canManage,
}: CardProps & { readonly canManage: boolean }): ReactNode => {
  const { person } = profile;
  return (
    <div className="mt-2 grid w-full gap-2">
      {person.status === 'draft' && canManage ? (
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
      {rolesHref === undefined ? null : (
        <a href={rolesHref} className={`${BUTTON_OUTLINE} justify-center`}>
          {t('admin.person.manage.roles')}
        </a>
      )}
    </div>
  );
};

export const PersonCard = (props: CardProps): ReactNode => {
  const { t, language, profile, reader, back, job, adding } = props;
  const name = textIn(profile.person.legalName, language);
  const canManage = holds(reader, 'people.person.manage');
  const jobLine = [job?.position, job?.department].filter(Boolean).join(' · ');
  return (
    <aside className="work-panel flex flex-col items-center gap-2 rounded-2xl border border-border bg-card p-6 text-center lg:sticky lg:top-24">
      <Picture t={t} profile={profile} back={back} name={name} canManage={canManage} />
      <h1 className="font-display mt-2 text-2xl font-bold">{name}</h1>
      {jobLine === '' ? null : <p className="text-sm text-muted-foreground">{jobLine}</p>}
      <StatusPill tone={TONE[profile.person.status] ?? 'muted'}>
        {t(`admin.person.status.${profile.person.status}`)}
      </StatusPill>
      {adding === 'photo' && canManage ? (
        <PhotoForm t={t} personId={profile.person.personId} back={back} />
      ) : null}
      <Facts {...props} />
      <Ways {...props} canManage={canManage} />
    </aside>
  );
};
