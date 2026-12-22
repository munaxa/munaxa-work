import type { ReactNode } from 'react';
import type { PersonProfileView } from '@work/people/contracts';

import { BilingualInput, FieldRow, SelectInput, TextInput } from '../shell/form-kit';
import { formatDate } from '../shell/format';
import type { Language, Translate } from '../shell/locale';
import { holds, type SessionProfile } from '../shell/session-profile';

import { textIn } from './locale';
import { NATIONALITIES } from './person-fields';
import { saveFamily, saveIdentity } from './personal-actions';
import {
  ChangePanel,
  InfoBox,
  InfoRows,
  identifierHidden,
  identifierOf,
  shownNumber,
} from './personal-parts';

/**
 * Identity and Family on the Personal tab (owner 22 Dec 2026): what a company in Jordan asks for
 * when it hires, each box with its own Change panel. Family members with a disability are not
 * asked (owner: "no need for people with disability in family").
 */

export const GENDERS = ['male', 'female'] as const;
export const MARITAL_STATUSES = ['single', 'married', 'divorced', 'widowed'] as const;
/** People keeps at most twenty children; the panel shows the ones recorded and two blank rows. */
const CHILD_ROWS = 20;

export interface PersonalProps {
  readonly t: Translate;
  readonly language: Language;
  readonly profile: PersonProfileView;
  readonly reader: SessionProfile | undefined;
  readonly back: string;
}

const countryName = (code: string | undefined, language: Language): string | undefined =>
  code === undefined
    ? undefined
    : (new Intl.DisplayNames([language], { type: 'region' }).of(code) ?? code);

const nationalityOf = (profile: PersonProfileView): string | undefined => {
  const held = (profile.nationalities ?? []).filter((one) => !one.withdrawn);
  return (held.find((one) => one.isPrimary) ?? held.at(-1))?.countryCode;
};

/**
 * Changing these needs the sensitive fields in view too: a panel opened without them would save
 * blanks over what is recorded.
 */
const mayChange = (props: PersonalProps): boolean =>
  holds(props.reader, 'people.person.manage') && !props.profile.person.sensitiveWithheld;

const coded = (t: Translate, group: string, code: string | undefined): string | undefined =>
  code === undefined || code === '' ? undefined : t(`admin.personal.${group}.${code}`);

/** Gender, nationality and the national number. */
const OriginFields = ({
  t,
  language,
  profile,
  nationality,
  reader,
}: PersonalProps & { readonly nationality: string | undefined }): ReactNode => {
  const { person } = profile;
  const nationalId = identifierOf(profile, 'national-id');
  // Each field only for a holder of the right that saves it, so Save never half-succeeds.
  const canNationality = holds(reader, 'people.nationality.manage');
  const canNumber = holds(reader, 'people.identifier.manage');
  return (
    <>
      <FieldRow>
        <SelectInput
          name="genderCode"
          label={t('admin.personal.gender')}
          placeholder={t('admin.form.choose')}
          choices={GENDERS.map((code) => ({
            value: code,
            label: t(`admin.personal.genders.${code}`),
          }))}
          {...(person.genderCode === undefined ? {} : { defaultValue: person.genderCode })}
        />
        {canNationality ? (
          <SelectInput
            name="nationality"
            label={t('admin.personal.nationality')}
            placeholder={t('admin.form.choose')}
            choices={NATIONALITIES.map((code) => ({
              value: code,
              label: countryName(code, language) ?? code,
            }))}
            {...(nationality === undefined ? {} : { defaultValue: nationality })}
          />
        ) : null}
      </FieldRow>
      {canNumber ? (
        <TextInput
          name="national-id.value"
          label={t('admin.personal.nationalNumber')}
          hint={
            nationalId === undefined
              ? t('admin.personal.numberHintNew')
              : t('admin.personal.numberHint').replace('{number}', shownNumber(nationalId) ?? '')
          }
          inputMode="numeric"
          dir="ltr"
        />
      ) : null}
    </>
  );
};

/** The fields of the Identity panel. */
const IdentityFields = ({
  nationality,
  ...props
}: PersonalProps & { readonly nationality: string | undefined }): ReactNode => {
  const { t, language, profile } = props;
  const { person } = profile;
  return (
    <>
      <BilingualInput
        name="legalName"
        label={t('admin.personal.fullName')}
        language={language}
        defaultValue={person.legalName}
      />
      <TextInput
        name="motherName"
        label={t('admin.personal.motherName')}
        {...(person.motherName === undefined ? {} : { defaultValue: person.motherName })}
      />
      <FieldRow>
        <TextInput
          name="dateOfBirth"
          type="date"
          label={t('admin.personal.dateOfBirth')}
          {...(person.dateOfBirth === undefined ? {} : { defaultValue: person.dateOfBirth })}
        />
        <TextInput
          name="placeOfBirth"
          label={t('admin.personal.placeOfBirth')}
          {...(person.placeOfBirth === undefined ? {} : { defaultValue: person.placeOfBirth })}
        />
      </FieldRow>
      <OriginFields {...props} nationality={nationality} />
    </>
  );
};

const IdentityForm = (props: PersonalProps): ReactNode => {
  const { t, profile, back } = props;
  const { person } = profile;
  const nationalId = identifierOf(profile, 'national-id');
  const nationality = nationalityOf(profile);
  return (
    <ChangePanel
      t={t}
      title={t('admin.personal.identity')}
      action={saveIdentity}
      wide
      hidden={{
        back,
        personId: person.personId,
        expectedVersion: String(person.version),
        'was.legalName.en': person.legalName.en,
        'was.legalName.ar': person.legalName.ar,
        'was.nationality': nationality,
        ...identifierHidden('national-id', nationalId),
      }}
    >
      <IdentityFields {...props} nationality={nationality} />
    </ChangePanel>
  );
};

export const IdentityBox = (props: PersonalProps): ReactNode => {
  const { t, language, profile } = props;
  const { person } = profile;
  const canChange = mayChange(props);
  return (
    <InfoBox
      id="identity"
      icon="idCard"
      title={t('admin.personal.identity')}
      change={canChange ? <IdentityForm {...props} /> : undefined}
    >
      <InfoRows
        t={t}
        rows={[
          { label: t('admin.personal.fullNameEn'), value: textIn(person.legalName, 'en') },
          { label: t('admin.personal.fullNameAr'), value: textIn(person.legalName, 'ar') },
          { label: t('admin.personal.motherName'), value: person.motherName },
          {
            label: t('admin.personal.dateOfBirth'),
            value:
              person.dateOfBirth === undefined
                ? undefined
                : formatDate(person.dateOfBirth, language),
          },
          { label: t('admin.personal.placeOfBirth'), value: person.placeOfBirth },
          { label: t('admin.personal.gender'), value: coded(t, 'genders', person.genderCode) },
          {
            label: t('admin.personal.nationality'),
            value: countryName(nationalityOf(profile), language),
          },
          {
            label: t('admin.personal.nationalNumber'),
            value: shownNumber(identifierOf(profile, 'national-id')),
            ltr: true,
          },
        ]}
      />
      {person.sensitiveWithheld ? (
        <p className="text-sm text-muted-foreground">{t('admin.personal.withheld')}</p>
      ) : null}
    </InfoBox>
  );
};

const FamilyForm = ({ t, profile, back }: PersonalProps): ReactNode => {
  const { person } = profile;
  const children = person.children ?? [];
  const rows = Math.min(CHILD_ROWS, Math.max(children.length + 2, 3));
  return (
    <ChangePanel
      t={t}
      title={t('admin.personal.family')}
      action={saveFamily}
      wide
      hidden={{ back, personId: person.personId, expectedVersion: String(person.version) }}
    >
      <FieldRow>
        <SelectInput
          name="maritalStatusCode"
          label={t('admin.personal.maritalStatus')}
          placeholder={t('admin.form.choose')}
          choices={MARITAL_STATUSES.map((code) => ({
            value: code,
            label: t(`admin.personal.marital.${code}`),
          }))}
          {...(person.maritalStatusCode === undefined
            ? {}
            : { defaultValue: person.maritalStatusCode })}
        />
        <TextInput
          name="spouseName"
          label={t('admin.personal.spouseName')}
          {...(person.spouseName === undefined ? {} : { defaultValue: person.spouseName })}
        />
      </FieldRow>
      <p className="text-sm font-semibold">{t('admin.personal.children')}</p>
      <p className="text-xs text-muted-foreground">{t('admin.personal.childrenHint')}</p>
      {Array.from({ length: rows }, (_, index) => {
        const child = children[index];
        return (
          <FieldRow key={index}>
            <TextInput
              name={`child.${String(index)}.name`}
              label={t('admin.personal.childName').replace('{n}', String(index + 1))}
              {...(child === undefined ? {} : { defaultValue: child.name })}
            />
            <TextInput
              name={`child.${String(index)}.dateOfBirth`}
              type="date"
              label={t('admin.personal.dateOfBirth')}
              {...(child?.dateOfBirth === undefined ? {} : { defaultValue: child.dateOfBirth })}
            />
          </FieldRow>
        );
      })}
    </ChangePanel>
  );
};

export const FamilyBox = ({
  taxFlags,
  ...props
}: PersonalProps & {
  /** From the payroll profile, changed on the Pay tab; undefined when it cannot be read. */
  readonly taxFlags: { readonly familyBook: boolean; readonly dependants: boolean } | undefined;
}): ReactNode => {
  const { t, language, profile } = props;
  const { person } = profile;
  const children = person.children ?? [];
  const yesNo = (value: boolean | undefined): string | undefined =>
    value === undefined ? undefined : t(value ? 'admin.personal.yes' : 'admin.personal.no');
  return (
    <InfoBox
      id="family"
      icon="users"
      title={t('admin.personal.family')}
      change={mayChange(props) ? <FamilyForm {...props} /> : undefined}
    >
      <InfoRows
        t={t}
        rows={[
          {
            label: t('admin.personal.maritalStatus'),
            value: coded(t, 'marital', person.maritalStatusCode),
          },
          { label: t('admin.personal.spouseName'), value: person.spouseName },
          {
            label: t('admin.personal.childrenCount'),
            value: person.children === undefined ? undefined : String(children.length),
          },
          { label: t('admin.personal.familyBook'), value: yesNo(taxFlags?.familyBook) },
          { label: t('admin.personal.dependants'), value: yesNo(taxFlags?.dependants) },
        ]}
      />
      {children.length === 0 ? null : (
        <ul className="flex flex-col gap-1 text-sm">
          {children.map((child, index) => (
            <li key={`${child.name}-${String(index)}`} className="flex justify-between gap-4">
              <bdi>{child.name}</bdi>
              <span className="text-muted-foreground">
                {child.dateOfBirth === undefined ? '' : formatDate(child.dateOfBirth, language)}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">{t('admin.personal.taxFlagsHint')}</p>
    </InfoBox>
  );
};
