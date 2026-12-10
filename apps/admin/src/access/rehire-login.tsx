import type { ReactNode } from 'react';
import { Section } from '@munaxa/ui';
import type { EmploymentView } from '@work/employment/contracts';

import { apiRead } from '../shell/api-request';
import { InlineAction } from '../shell/form-kit';
import type { Translate } from '../shell/locale';
import { holds, type SessionProfile } from '../shell/session-profile';

import { LINK_PERMISSION } from './job-link';
import { moveLoginToJob } from './login-actions';
import { LOGIN_PERMISSION, type EmploymentLogin } from './sign-ins';

/**
 * Rehire (owner pick 10 Dec 2026). Somebody who left comes back: HR gives the person a new job
 * ("Give a job" on All employees or the person page), and on that new job this card offers to move
 * the login of their old, ended job here, so they sign in as before and see the new job. Shown
 * instead of "Add employee login" only when there is such a login; the API checks again that both
 * jobs are the same person's and that the old one ended, and Identity decides who may.
 */

/** The ended job whose login can move to this one. */
export interface RehireSource {
  readonly employmentId: string;
  readonly employmentNumber: string;
  readonly signsInAs: string;
}

interface Paged {
  readonly items?: readonly EmploymentView[];
}

/** Whether this job could take a login from an older one, and the reader may move it. */
const couldTake = (
  employment: EmploymentView,
  profile: SessionProfile | undefined,
  login: EmploymentLogin | undefined,
): boolean =>
  login?.hasLogin === false &&
  employment.status !== 'ended' &&
  holds(profile, LINK_PERMISSION) &&
  holds(profile, LOGIN_PERMISSION);

/** The login of one ended job, when it still belongs to a sign-in that has not ended. */
const movableLogin = async (job: EmploymentView): Promise<RehireSource | undefined> => {
  const held = await apiRead<EmploymentLogin>(
    `/identity/employments/${encodeURIComponent(job.employmentId)}/login`,
  );
  if (held?.hasLogin !== true || held.membershipStatus === 'ended') return undefined;
  return {
    employmentId: job.employmentId,
    employmentNumber: job.employmentNumber,
    signsInAs: held.email ?? held.employeeNumber ?? job.employmentNumber,
  };
};

/** The person's most recent ended job that still has a login, when this job could take it. */
export const loadRehireSource = async (
  employment: EmploymentView,
  profile: SessionProfile | undefined,
  login: EmploymentLogin | undefined,
): Promise<RehireSource | undefined> => {
  if (!couldTake(employment, profile, login)) return undefined;
  const jobs = await apiRead<Paged>(
    `/employments?personId=${encodeURIComponent(employment.personId)}&page=1&size=100`,
  );
  const ended = (jobs?.items ?? [])
    .filter((job) => job.status === 'ended' && job.employmentId !== employment.employmentId)
    .sort((left, right) => (right.endDate ?? '').localeCompare(left.endDate ?? ''));
  for (const job of ended.slice(0, 5)) {
    const source = await movableLogin(job);
    if (source !== undefined) return source;
  }
  return undefined;
};

export const RehireLoginCard = ({
  t,
  employmentId,
  source,
  back,
}: {
  readonly t: Translate;
  readonly employmentId: string;
  readonly source: RehireSource;
  readonly back: string;
}): ReactNode => (
  <Section title={t('admin.login.rehire.title')}>
    <p className="text-sm">
      {t('admin.login.rehire.lead')}{' '}
      <bdi dir="ltr" className="font-mono">
        {source.signsInAs}
      </bdi>{' '}
      (<bdi dir="ltr">{source.employmentNumber}</bdi>)
    </p>
    <div className="flex flex-wrap gap-2">
      <InlineAction
        action={moveLoginToJob}
        back={back}
        fields={{ employmentId, fromEmploymentId: source.employmentId }}
        label={t('admin.login.rehire.move')}
        variant="default"
      />
    </div>
  </Section>
);
