import type { ReactNode } from 'react';

import { FormCard } from '../shell/form-kit';
import { formatDateTime } from '../shell/format';
import type { Language, Translate } from '../shell/locale';

import { saveStatutoryProfile } from './statutory-actions';
import {
  PROFILE_MANAGE,
  PROFILE_READ,
  type JordanProfile,
  type RecordedProfile,
} from './statutory';
import { CostFields } from './statutory-cost-fields';
import { SscFields, TaxFields } from './statutory-fields';

/** The Jordan statutory profile form, its status line, and the way to it from a job record. */

/** Which version is in force, and who recorded it; or that nothing is and the default applies. */
export const ProfileStatus = ({
  t,
  language,
  recorded,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly recorded: RecordedProfile | undefined;
}): ReactNode => (
  <p className="text-sm text-muted-foreground">
    {recorded === undefined
      ? t('admin.statutory.defaultApplies')
      : t('admin.statutory.recorded')
          .replace('{version}', String(recorded.profileVersion))
          .replace('{when}', formatDateTime(recorded.recordedAt, language))}
  </p>
);

export const StatutoryForm = ({
  t,
  employmentId,
  recorded,
  profile,
  back,
}: {
  readonly t: Translate;
  readonly employmentId: string;
  readonly recorded: RecordedProfile | undefined;
  readonly profile: JordanProfile;
  readonly back: string;
}): ReactNode => (
  <FormCard
    title={t('admin.statutory.formTitle')}
    description={t('admin.statutory.formLead')}
    action={saveStatutoryProfile}
    back={back}
    submitLabel={t('admin.statutory.save')}
  >
    <input type="hidden" name="employmentId" value={employmentId} />
    {recorded === undefined ? null : (
      <input type="hidden" name="expectedVersion" value={String(recorded.profileVersion)} />
    )}
    <TaxFields t={t} profile={profile} />
    <CostFields t={t} profile={profile} />
    <SscFields t={t} profile={profile} />
  </FormCard>
);

/** From the job record to its payroll profile, for somebody who may read or record it. */
export const StatutoryLink = ({
  t,
  language,
  employmentId,
  grants,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly employmentId: string;
  readonly grants: readonly string[] | undefined;
}): ReactNode =>
  grants?.includes(PROFILE_READ) === true || grants?.includes(PROFILE_MANAGE) === true ? (
    <p className="text-sm">
      <a
        className="underline underline-offset-4"
        href={`/employment/${encodeURIComponent(employmentId)}/payroll-profile?lang=${language}`}
      >
        {t('admin.statutory.link')}
      </a>
    </p>
  ) : null;
