import type { ReactNode } from 'react';
import { Section } from '@munaxa/ui';

import { CheckboxInput, FormCard, SelectInput, type Choice } from '../shell/form-kit';
import { employmentChoices, employmentNames } from '../shell/choices';
import { holds, type SessionProfile } from '../shell/session-profile';
import type { Language, Translate } from '../shell/locale';

import { linkJob } from './actions';
import type { JobLink, MemberAccess } from './api';

/** What linking a member to their job needs (Identity's `identity.employment-link.manage`). */
export const LINK_PERMISSION = 'identity.employment-link.manage';
/** And opening their portals (`identity.portal.manage`): the organisation administrator holds both. */
export const PORTAL_PERMISSION = 'identity.portal.manage';

/** Whether the reader may link a member to a job and open their portals. */
export const mayLink = (profile: SessionProfile | undefined): boolean =>
  holds(profile, LINK_PERMISSION) && holds(profile, PORTAL_PERMISSION);

/** The section's data: the jobs to offer, or the names of the jobs already linked. */
export const jobLinkProps = async (
  access: MemberAccess,
  language: Language,
  canLink: boolean,
): Promise<{
  readonly jobs: readonly JobLink[] | undefined;
  readonly jobNames: ReadonlyMap<string, string>;
  readonly choices: readonly Choice[];
  readonly canLink: boolean;
}> => {
  const linked = (access.jobs?.length ?? 0) > 0;
  const [choices, jobNames] = await Promise.all([
    canLink && access.jobs?.length === 0 ? employmentChoices(language) : Promise.resolve([]),
    linked ? employmentNames(language) : Promise.resolve(new Map<string, string>()),
  ]);
  return { jobs: access.jobs, jobNames, choices, canLink };
};

/**
 * The job this member holds (new-customer walkthrough E2). A colleague invited from Roles and
 * access arrives with no job; once HR has added their job, an administrator links the two here so
 * they also get the employee portal (and, for a manager, the team portal). Never offered on the
 * reader's own record: Work refuses a link to the caller's own membership.
 */
export const JobLinkSection = ({
  t,
  language,
  membershipId,
  jobs,
  jobNames,
  choices,
  back,
  canLink,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly membershipId: string;
  readonly jobs: readonly JobLink[] | undefined;
  readonly jobNames: ReadonlyMap<string, string>;
  readonly choices: readonly Choice[];
  readonly back: string;
  readonly canLink: boolean;
}): ReactNode => {
  if (jobs === undefined) return null;
  if (jobs.length > 0) {
    return (
      <Section title={t('admin.jobLink.title')}>
        <ul className="text-sm">
          {jobs.map((job) => (
            <li key={job.id}>
              <a
                className="underline underline-offset-4"
                href={`/employment/${encodeURIComponent(job.employmentId)}?lang=${language}`}
              >
                {jobNames.get(job.employmentId) ?? t('admin.jobLink.aJob')}
              </a>
              {job.isPrimary ? ` · ${t('admin.jobLink.primary')}` : ''}
            </li>
          ))}
        </ul>
      </Section>
    );
  }
  if (!canLink || choices.length === 0) {
    return (
      <Section title={t('admin.jobLink.title')}>
        <p className="text-sm text-muted-foreground">{t('admin.jobLink.none')}</p>
      </Section>
    );
  }
  return (
    <FormCard
      title={t('admin.jobLink.title')}
      description={t('admin.jobLink.lead')}
      action={linkJob}
      back={back}
      submitLabel={t('admin.jobLink.submit')}
    >
      <input type="hidden" name="membershipId" value={membershipId} />
      <SelectInput name="employmentId" label={t('admin.jobLink.job')} choices={choices} required />
      <CheckboxInput name="managerPortal" label={t('admin.jobLink.managerPortal')} />
    </FormCard>
  );
};
