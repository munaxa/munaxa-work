import type { ReactNode } from 'react';

import { FieldRow, FormCard, SelectInput, TextInput } from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';

import { inviteColleague } from './actions';
import type { WorkRole } from './api';

/**
 * "Invite a colleague" (new-customer walkthrough E2, owner decision of 2 Dec 2026). The first
 * thing a new company's administrator does: bring in the HR manager, who then adds the employees.
 * Shown only to somebody who may give roles; the API and Identity decide again.
 */
export const InviteColleague = ({
  t,
  language,
  roles,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly roles: readonly WorkRole[];
}): ReactNode => (
  <FormCard
    title={t('admin.colleague.title')}
    description={t('admin.colleague.lead')}
    action={inviteColleague}
    back={`/access?lang=${language}`}
    submitLabel={t('admin.colleague.submit')}
  >
    <input type="hidden" name="lang" value={language} />
    <FieldRow>
      <TextInput name="email" type="email" label={t('admin.colleague.email')} dir="ltr" required />
      <TextInput name="displayName" label={t('admin.colleague.name')} required />
    </FieldRow>
    <FieldRow>
      <SelectInput
        name="role"
        label={t('admin.colleague.role')}
        hint={t('admin.colleague.roleHint')}
        choices={roles.map((role) => ({ value: role.key, label: role.name }))}
        defaultValue={roles.some((role) => role.key === 'work-hr-admin') ? 'work-hr-admin' : ''}
        required
      />
      <SelectInput
        name="locale"
        label={t('admin.login.locale')}
        choices={[
          { value: 'ar', label: t('admin.login.localeAr') },
          { value: 'en', label: t('admin.login.localeEn') },
        ]}
        defaultValue={language}
        required
      />
    </FieldRow>
  </FormCard>
);
