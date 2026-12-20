import type { ReactNode } from 'react';
import { Card } from '@munaxa/ui';
import type { TenantSettingsView } from '@work/organization/contracts';

import {
  BilingualInput,
  CheckboxInput,
  FieldRow,
  FormCard,
  SelectInput,
  TextInput,
  type Choice,
} from '../shell/form-kit';
import type { RegistrationOptions } from '../shell/choices';
import type { Language, Translate } from '../shell/locale';
import { today } from '../shell/page-context';

import {
  createUnit,
  definePosition,
  defineUnitType,
  allowLegalRegistration,
  registerLegalEntity,
  saveTenantSettings,
} from './actions';

/**
 * The forms of the company set-up screen (C-2), one component each.
 *
 * Defaults are Jordan's, because the first customers are Jordanian (Asia/Amman, JO, JOD, Arabic
 * first); every one is an ordinary field the company can change.
 */

interface FormProps {
  readonly t: Translate;
  readonly back: string;
}

const STEPS = ['settings', 'levels', 'units', 'registration', 'positions', 'week'] as const;

/** Where the company is in its set-up: six steps, each ticked once the API holds it. */
export const SetupSteps = ({
  t,
  done,
}: {
  readonly t: Translate;
  readonly done: Readonly<Record<(typeof STEPS)[number], boolean>>;
}): ReactNode => (
  <Card className="flex flex-col gap-2 p-6">
    <h2 className="text-lg font-medium">{t('admin.org.steps')}</h2>
    <ol className="flex flex-col gap-1 text-sm">
      {STEPS.map((step, index) => (
        <li key={step} className="flex items-center gap-2">
          <span aria-hidden="true">{done[step] ? '✓' : `${String(index + 1)}.`}</span>
          <span>{t(`admin.org.step.${step}`)}</span>
          <span className="sr-only">
            {done[step] ? t('admin.org.stepDone') : t('admin.org.stepToDo')}
          </span>
        </li>
      ))}
    </ol>
  </Card>
);

/** What the form starts from: the company's saved values, else the defaults for a Jordanian company. */
interface SettingsDefaults {
  readonly language: string;
  readonly calendar: string;
  readonly timeZone: string;
  readonly numerals: string;
  readonly invitationValidityDays: string;
  readonly portals: readonly string[] | undefined;
}

const JORDAN_DEFAULTS: SettingsDefaults = {
  language: 'ar',
  calendar: 'gregorian',
  timeZone: 'Asia/Amman',
  numerals: 'western',
  invitationValidityDays: '7',
  portals: undefined,
};

const settingsDefaults = (settings: TenantSettingsView | undefined): SettingsDefaults =>
  settings === undefined
    ? JORDAN_DEFAULTS
    : {
        language: settings.language,
        calendar: settings.calendar,
        timeZone: settings.timeZone,
        numerals: settings.numerals,
        invitationValidityDays: String(settings.invitationValidityDays),
        portals: settings.defaultPortals,
      };

const choicesOf = (t: Translate, kind: string, values: readonly string[]): Choice[] =>
  values.map((value) => ({ value, label: t(`admin.value.${kind}.${value}`) }));

const RegionalFields = ({
  t,
  initial,
}: {
  readonly t: Translate;
  readonly initial: SettingsDefaults;
}): ReactNode => (
  <>
    <FieldRow>
      <SelectInput
        name="language"
        label={t('admin.org.language')}
        choices={choicesOf(t, 'language', ['ar', 'en'])}
        required
        defaultValue={initial.language}
      />
      <SelectInput
        name="calendar"
        label={t('admin.org.calendar')}
        choices={choicesOf(t, 'calendar', ['gregorian', 'hijri'])}
        required
        defaultValue={initial.calendar}
      />
    </FieldRow>
    <FieldRow>
      <TextInput
        name="timeZone"
        label={t('admin.org.timeZone')}
        required
        defaultValue={initial.timeZone}
        dir="ltr"
      />
      <SelectInput
        name="numerals"
        label={t('admin.org.numerals')}
        choices={choicesOf(t, 'numerals', ['western', 'arabic-indic'])}
        required
        defaultValue={initial.numerals}
      />
    </FieldRow>
  </>
);

export const SettingsForm = ({
  t,
  back,
  settings,
}: FormProps & { readonly settings: TenantSettingsView | undefined }): ReactNode => {
  const initial = settingsDefaults(settings);
  return (
    <FormCard
      title={t('admin.org.settings')}
      description={t('admin.org.settingsLead')}
      action={saveTenantSettings}
      back={back}
      submitLabel={t('admin.form.save')}
    >
      {settings === undefined ? null : (
        <input type="hidden" name="expectedVersion" value={String(settings.version)} />
      )}
      <RegionalFields t={t} initial={initial} />
      <TextInput
        name="invitationValidityDays"
        type="number"
        label={t('admin.org.invitationDays')}
        required
        defaultValue={initial.invitationValidityDays}
      />
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">{t('admin.org.defaultPortals')}</legend>
        {(['employee', 'manager'] as const).map((portal) => (
          <CheckboxInput
            key={portal}
            name="defaultPortals"
            value={portal}
            label={t(`admin.value.portal.${portal}`)}
            defaultChecked={initial.portals === undefined || initial.portals.includes(portal)}
          />
        ))}
      </fieldset>
    </FormCard>
  );
};

export const UnitTypeForm = ({
  t,
  back,
  language,
}: FormProps & { readonly language: Language }): ReactNode => (
  <FormCard
    title={t('admin.org.levels')}
    description={t('admin.org.levelsLead')}
    action={defineUnitType}
    back={back}
    submitLabel={t('admin.org.addLevel')}
  >
    <BilingualInput name="name" label={t('admin.org.levelName')} language={language} />
    <FieldRow>
      <TextInput
        name="code"
        label={t('admin.form.code')}
        hint={t('admin.org.codeHint')}
        required
        dir="ltr"
      />
      <TextInput
        name="ordinal"
        type="number"
        label={t('admin.org.ordinal')}
        hint={t('admin.org.ordinalHint')}
        defaultValue="1"
        required
      />
    </FieldRow>
    <CheckboxInput name="allowedAtRoot" label={t('admin.org.allowedAtRoot')} />
    <CheckboxInput name="carriesLegalEntity" label={t('admin.org.carriesLegalEntity')} />
  </FormCard>
);

export const UnitForm = ({
  t,
  back,
  language,
  unitTypes,
  units,
}: FormProps & {
  readonly language: Language;
  readonly unitTypes: readonly Choice[];
  readonly units: readonly Choice[];
}): ReactNode => (
  <FormCard
    title={t('admin.org.units')}
    description={t('admin.org.unitsLead')}
    action={createUnit}
    back={back}
    submitLabel={t('admin.org.addUnit')}
  >
    {unitTypes.length === 0 ? (
      <p className="text-sm text-muted-foreground">{t('admin.org.needLevel')}</p>
    ) : null}
    <BilingualInput name="name" label={t('admin.org.unitName')} language={language} />
    <FieldRow>
      <SelectInput
        name="unitTypeId"
        label={t('admin.org.level')}
        choices={unitTypes}
        required
        placeholder={t('admin.form.choose')}
      />
      <SelectInput
        name="parentUnitId"
        label={t('admin.org.parent')}
        choices={units}
        placeholder={t('admin.org.noParent')}
        hint={t('admin.org.parentHint')}
      />
    </FieldRow>
    <FieldRow>
      <TextInput
        name="code"
        label={t('admin.form.code')}
        hint={t('admin.org.codeHint')}
        required
        dir="ltr"
      />
      <TextInput
        name="effectiveFrom"
        type="date"
        label={t('admin.form.effectiveFrom')}
        required
        defaultValue={today()}
      />
    </FieldRow>
  </FormCard>
);

/** Country and currency, as ISO codes, defaulting to Jordan. */
const CountryFields = ({ t }: { readonly t: Translate }): ReactNode => (
  <FieldRow>
    <TextInput
      name="countryCode"
      label={t('admin.org.country')}
      required
      defaultValue="JO"
      maxLength={2}
      dir="ltr"
    />
    <TextInput
      name="currencyCode"
      label={t('admin.org.currency')}
      required
      defaultValue="JOD"
      maxLength={3}
      dir="ltr"
    />
  </FieldRow>
);

const NoRegistrationUnit = ({ t }: Pick<FormProps, 't'>): ReactNode => (
  <Card className="flex flex-col gap-2 p-6">
    <h2 className="text-lg font-semibold">{t('admin.org.registration')}</h2>
    <p className="text-sm text-muted-foreground">{t('admin.org.registrationNoUnit')}</p>
  </Card>
);

// No unit's level can hold a registration yet: offer to allow it on the top level, in the same
// step, instead of a form that can only fail.
const AllowRegistration = ({
  t,
  back,
  allowable,
}: FormProps & {
  readonly allowable: NonNullable<RegistrationOptions['allowable']>;
}): ReactNode => (
  <FormCard
    title={t('admin.org.registration')}
    description={t('admin.org.registrationAllow').replace('{level}', allowable.name)}
    action={allowLegalRegistration}
    back={back}
    submitLabel={t('admin.org.registrationAllowButton').replace('{level}', allowable.name)}
  >
    <input type="hidden" name="unitTypeId" value={allowable.id} />
    <input type="hidden" name="expectedVersion" value={String(allowable.version)} />
  </FormCard>
);

export const LegalEntityForm = ({
  t,
  back,
  language,
  options,
}: FormProps & {
  readonly language: Language;
  readonly options: RegistrationOptions;
}): ReactNode => {
  if (options.units.length === 0) {
    return options.allowable === undefined ? (
      <NoRegistrationUnit t={t} />
    ) : (
      <AllowRegistration t={t} back={back} allowable={options.allowable} />
    );
  }
  return (
    <FormCard
      title={t('admin.org.registration')}
      description={t('admin.org.registrationLead')}
      action={registerLegalEntity}
      back={back}
      submitLabel={t('admin.org.register')}
    >
      <SelectInput
        name="unitId"
        label={t('admin.org.registeredUnit')}
        choices={[...options.units]}
        required
        defaultValue={options.units[0]?.value ?? ''}
      />
      <BilingualInput
        name="registeredName"
        label={t('admin.org.registeredName')}
        language={language}
      />
      <FieldRow>
        <TextInput
          name="registrationNumber"
          label={t('admin.org.registrationNumber')}
          required
          dir="ltr"
        />
        <TextInput name="taxIdentifier" label={t('admin.org.taxIdentifier')} dir="ltr" />
      </FieldRow>
      <CountryFields t={t} />
      <TextInput
        name="effectiveFrom"
        type="date"
        label={t('admin.form.effectiveFrom')}
        required
        defaultValue={today()}
      />
    </FormCard>
  );
};

export const PositionForm = ({
  t,
  back,
  language,
}: FormProps & { readonly language: Language }): ReactNode => (
  <FormCard
    title={t('admin.org.positions')}
    description={t('admin.org.positionsLead')}
    action={definePosition}
    back={back}
    submitLabel={t('admin.org.addPosition')}
  >
    <BilingualInput name="title" label={t('admin.org.positionTitle')} language={language} />
    <FieldRow>
      <TextInput
        name="code"
        label={t('admin.form.code')}
        hint={t('admin.org.codeHint')}
        required
        dir="ltr"
      />
      <TextInput name="grade" label={t('admin.org.grade')} />
    </FieldRow>
    <FieldRow>
      <TextInput name="family" label={t('admin.org.family')} />
      <TextInput
        name="effectiveFrom"
        type="date"
        label={t('admin.form.effectiveFrom')}
        required
        defaultValue={today()}
      />
    </FieldRow>
  </FormCard>
);
