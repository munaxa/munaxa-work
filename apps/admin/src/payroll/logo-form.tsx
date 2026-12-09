import type { ReactNode } from 'react';

import { FormCard } from '../shell/form-kit';
import { holds, type SessionProfile } from '../shell/session-profile';

import { removeCompanyLogo, uploadCompanyLogo } from './logo-actions';
import type { Language, Translate } from './locale';

const MANAGE = 'payroll.manage';

/**
 * The company logo printed at the top of every payslip (owner, 8 Dec 2026): PNG or JPEG, at most
 * 512 KB. A new one replaces the old; removing it prints payslips without a logo. The printed
 * payslip is where the current one is seen.
 */
export const LogoForm = ({
  t,
  language,
  profile,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly profile: SessionProfile | undefined;
}): ReactNode => {
  if (!holds(profile, MANAGE)) return null;
  const back = `/payroll?view=setup&lang=${language}`;
  return (
    <FormCard
      title={t('admin.payrollLogo.title')}
      description={t('admin.payrollLogo.lead')}
      action={uploadCompanyLogo}
      back={back}
      submitLabel={t('admin.payrollLogo.submit')}
    >
      <input
        type="file"
        name="logo"
        accept="image/png,image/jpeg"
        required
        aria-label={t('admin.payrollLogo.title')}
        className="text-sm file:me-3 file:rounded-md file:border file:border-border file:bg-card file:px-3 file:py-1.5 file:text-sm"
      />
      <button
        type="submit"
        formAction={removeCompanyLogo}
        formNoValidate
        className="text-sm underline underline-offset-4"
      >
        {t('admin.payrollLogo.remove')}
      </button>
    </FormCard>
  );
};
