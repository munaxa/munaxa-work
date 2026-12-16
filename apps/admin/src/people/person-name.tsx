import type { ReactNode } from 'react';

import { BilingualInput, TextInput } from '../shell/form-kit';
import { holds } from '../shell/session-profile';

import { recordPersonName } from './person-actions';
import type { PersonPageProps } from './person-profile';
import { OpenForm, ProfileSection, opener } from './profile-section';

/** The legal name in force, and the form to correct or change it (owner pick 16 Dec 2026). */
export const NameSection = ({
  t,
  language,
  profile,
  reader,
  back,
  adding,
}: PersonPageProps): ReactNode => {
  const canManage = holds(reader, 'people.person.manage');
  const open = canManage && adding === 'name';
  const { legalName } = profile.person;
  return (
    <ProfileSection
      id="name"
      icon="idCard"
      title={t('admin.person.legalName')}
      open={open}
      openLabel={canManage ? t('admin.person.card.change') : undefined}
      openTitle={t('admin.person.changeName')}
      openHref={opener(back, 'name')}
    >
      <div className="flex flex-col text-sm">
        <span className="text-xs text-muted-foreground">
          {t('admin.person.card.bothLanguages')}
        </span>
        <span className="font-semibold">
          {[legalName.en, legalName.ar].filter(Boolean).join(' · ')}
        </span>
      </div>
      {open ? (
        <OpenForm
          t={t}
          description={t('admin.person.changeNameLead')}
          action={recordPersonName}
          back={back}
          submitLabel={t('admin.person.saveName')}
        >
          <input type="hidden" name="personId" value={profile.person.personId} />
          <BilingualInput
            name="legalName"
            label={t('admin.person.legalName')}
            language={language}
            required
            defaultValue={profile.person.legalName}
          />
          <TextInput name="effectiveFrom" label={t('admin.person.from')} type="date" />
        </OpenForm>
      ) : null}
    </ProfileSection>
  );
};
