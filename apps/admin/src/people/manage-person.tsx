import type { ReactNode } from 'react';
import { Badge } from '@munaxa/ui';
import type { EmploymentView } from '@work/employment/contracts';

import { loadEmploymentLogin, type EmploymentLogin } from '../access/sign-ins';
import { apiRead } from '../shell/api-request';
import type { Language, Translate } from '../shell/locale';
import { Panel } from '../shell/page-parts';
import { holds, type SessionProfile } from '../shell/session-profile';

/**
 * "Manage this person" (owner pick 10 Dec 2026): on the person's page, every job they have had,
 * how each one signs in, and the way to each thing HR does next. Nothing here changes anything by
 * itself: each link opens the screen that already does it and decides who may (the job's Login
 * section for a login, setup code, employment number or Undo; Roles and access for what they can
 * do; "Give a new job" to hire them again, after which their old login moves on the new job).
 */

export interface ManagedJob {
  readonly job: EmploymentView;
  /** Undefined when the reader may not see logins, or the read failed. */
  readonly login: EmploymentLogin | undefined;
}

interface Paged {
  readonly items?: readonly EmploymentView[];
}

/** At most this many jobs are shown, newest first; nobody has had more in one company. */
const MOST = 10;

export const loadManagedJobs = async (
  personId: string,
  reader: SessionProfile | undefined,
): Promise<readonly ManagedJob[] | undefined> => {
  const jobs = await apiRead<Paged>(
    `/employments?personId=${encodeURIComponent(personId)}&page=1&size=100`,
  );
  if (jobs?.items === undefined) return undefined;
  const newest = [...jobs.items]
    .filter((job) => job.personId === personId)
    .sort((left, right) => right.startDate.localeCompare(left.startDate))
    .slice(0, MOST);
  return Promise.all(
    newest.map(async (job) => ({
      job,
      login: await loadEmploymentLogin(job.employmentId, reader),
    })),
  );
};

const TONE: Readonly<Record<string, 'success' | 'warning' | 'muted'>> = {
  active: 'success',
  suspended: 'warning',
};

const SignIn = ({
  t,
  language,
  login,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly login: EmploymentLogin | undefined;
}): ReactNode => {
  if (login === undefined) return <span className="text-muted-foreground">-</span>;
  if (!login.hasLogin)
    return <span className="text-muted-foreground">{t('admin.person.manage.noLogin')}</span>;
  return (
    <span className="flex flex-wrap items-center gap-2">
      <bdi dir="ltr" className="font-mono">
        {login.email ?? login.employeeNumber ?? ''}
      </bdi>
      {login.membershipStatus === undefined || login.membershipStatus === 'active' ? null : (
        <Badge tone="warning">{t(`admin.person.manage.signIn.${login.membershipStatus}`)}</Badge>
      )}
      <a
        className="underline underline-offset-4"
        href={`/access/${encodeURIComponent(login.membershipId)}?lang=${language}`}
      >
        {t('admin.person.manage.roles')}
      </a>
    </span>
  );
};

/**
 * One row per job: its position and department (owner 22 Dec 2026: never a number like AMCO101),
 * its state, and how it signs in. The job opens on this same page, on its Job tab.
 */
const JobsTable = ({
  t,
  language,
  jobs,
  labelOf,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly jobs: readonly ManagedJob[];
  readonly labelOf: (employmentId: string) => string;
}): ReactNode => (
  <table className="w-full text-sm">
    <thead className="text-start text-xs text-muted-foreground">
      <tr>
        <th className="px-3 py-2 text-start font-medium">{t('admin.person.manage.job')}</th>
        <th className="px-3 py-2 text-start font-medium">{t('admin.person.manage.state')}</th>
        <th className="px-3 py-2 text-start font-medium">{t('admin.person.manage.signsIn')}</th>
      </tr>
    </thead>
    <tbody>
      {jobs.map(({ job, login }) => (
        <tr key={job.employmentId} className="border-t border-border">
          <td className="px-3 py-3">
            <bdi className="font-semibold">{labelOf(job.employmentId)}</bdi>
          </td>
          <td className="px-3 py-3">
            <Badge tone={TONE[job.status] ?? 'muted'}>
              {t(`admin.person.manage.jobStatus.${job.status}`)}
            </Badge>
          </td>
          <td className="px-3 py-3">
            <SignIn t={t} language={language} login={login} />
          </td>
        </tr>
      ))}
    </tbody>
  </table>
);

export const ManagePersonSection = ({
  t,
  language,
  personId,
  jobs,
  reader,
  labelOf,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly personId: string;
  readonly jobs: readonly ManagedJob[] | undefined;
  readonly reader: SessionProfile | undefined;
  readonly labelOf: (employmentId: string) => string;
}): ReactNode => {
  if (jobs === undefined) return null;
  // Nobody holds two jobs at once and the API refuses a second running one (owner 22 Dec 2026):
  // a new job is offered only once every job has ended, or to somebody never hired.
  const working = jobs.some(({ job }) => job.status !== 'ended');
  const canHire = holds(reader, 'employment.employment.manage') && !working;
  const hireHref = `/employment/new?personId=${encodeURIComponent(personId)}&lang=${language}`;
  return (
    <div id="jobs" className="scroll-mt-24">
      <Panel
        icon="briefcase"
        title={t('admin.person.manage.title')}
        actions={
          canHire ? (
            <a
              href={hireHref}
              className="rounded-lg border border-border px-3 py-1.5 text-sm font-semibold text-primary hover:bg-muted"
            >
              +{' '}
              {t(jobs.length === 0 ? 'admin.person.manage.giveJob' : 'admin.person.manage.rehire')}
            </a>
          ) : undefined
        }
      >
        <p className="text-sm text-muted-foreground">{t('admin.person.manage.lead')}</p>
        {jobs.length === 0 ? (
          <p className="text-sm">{t('admin.person.manage.noJobs')}</p>
        ) : (
          <JobsTable t={t} language={language} jobs={jobs} labelOf={labelOf} />
        )}
        {canHire && jobs.length > 0 ? (
          <p className="text-sm text-muted-foreground">{t('admin.person.manage.rehireHint')}</p>
        ) : null}
      </Panel>
    </div>
  );
};
