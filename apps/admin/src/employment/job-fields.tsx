import type { ReactNode } from 'react';

import { FieldRow, SelectInput, TextInput, type Choice } from '../shell/form-kit';
import type { Translate } from '../shell/locale';
import { today } from '../shell/page-context';

/**
 * The fields of a new job, shared by "Give someone a job" and step 2 of "New employee".
 *
 * The person is chosen from the register by name, never typed as an identifier, unless the job is
 * for a person already fixed by the step before. Placing the job in a department and position, and
 * naming its manager, are optional and sent in the same step when chosen.
 */

/** Employment type codes a Jordanian company commonly uses. Codes the company owns; labels ours. */
export const EMPLOYMENT_TYPES = ['full-time', 'part-time', 'fixed-term', 'temporary', 'intern'];

/** Contract kinds Jordanian labour law distinguishes; each is an ordinary tenant code. */
export const CONTRACT_TYPES = ['indefinite', 'fixed-term'] as const;

export interface JobChoices {
  readonly people: readonly Choice[];
  readonly units: readonly Choice[];
  readonly positions: readonly Choice[];
  /** Current jobs a manager can be chosen from. Absent where the form does not offer it. */
  readonly managers?: readonly Choice[];
  /** The company's staff grades (owner, 28 Dec 2026). Absent or empty: no grade field. */
  readonly grades?: readonly Choice[];
}

/** Values a form shows again after a round trip (New employee, after adding a position). */
export type JobValues = Readonly<Partial<Record<JobValueName, string>>>;

export type JobValueName =
  | 'employmentTypeCode'
  | 'startDate'
  | 'contractTypeCode'
  | 'workingHoursPerWeek'
  | 'employmentNumber'
  | 'unitId'
  | 'positionId'
  | 'managerEmploymentId'
  | 'employmentClassCode';

const ContractFields = ({
  t,
  values,
}: {
  readonly t: Translate;
  readonly values: JobValues;
}): ReactNode => (
  <>
    <FieldRow>
      <SelectInput
        name="contractTypeCode"
        label={t('admin.employment.contractType')}
        choices={CONTRACT_TYPES.map((value) => ({
          value,
          label: t(`admin.employment.contractTypes.${value}`),
        }))}
        required
        defaultValue={values.contractTypeCode ?? 'indefinite'}
      />
      <TextInput
        name="workingHoursPerWeek"
        type="number"
        label={t('admin.employment.weeklyHours')}
        hint={t('admin.employment.weeklyHoursHint')}
        required
        defaultValue={values.workingHoursPerWeek ?? '40'}
      />
    </FieldRow>
    <TextInput
      name="employmentNumber"
      label={t('admin.employment.externalNumber')}
      hint={t('admin.employment.externalNumberHint')}
      {...(values.employmentNumber === undefined ? {} : { defaultValue: values.employmentNumber })}
    />
  </>
);

const PersonField = ({
  t,
  people,
  chosen,
  fixed,
}: {
  readonly t: Translate;
  readonly people: readonly Choice[];
  readonly chosen: string | undefined;
  readonly fixed: boolean;
}): ReactNode =>
  fixed && chosen !== undefined ? (
    <input type="hidden" name="personId" value={chosen} />
  ) : (
    <SelectInput
      name="personId"
      label={t('admin.employment.person')}
      choices={people}
      required
      placeholder={t('admin.form.choose')}
      {...(chosen === undefined ? {} : { defaultValue: chosen })}
      hint={people.length === 0 ? t('admin.employment.noPeople') : undefined}
    />
  );

/** Department, position and manager: each optional, each sent with the job when chosen. */
const PlacementFields = ({
  t,
  choices,
  values,
  positionSlot,
}: {
  readonly t: Translate;
  readonly choices: JobChoices;
  readonly values: JobValues;
  readonly positionSlot: ReactNode;
}): ReactNode => (
  <>
    <FieldRow>
      <SelectInput
        name="unitId"
        label={t('admin.employment.unit')}
        choices={choices.units}
        placeholder={t('admin.form.optional')}
        hint={choices.units.length === 0 ? t('admin.employment.noUnits') : undefined}
        {...(values.unitId === undefined ? {} : { defaultValue: values.unitId })}
      />
      <SelectInput
        name="positionId"
        label={t('admin.employment.position')}
        choices={choices.positions}
        placeholder={t('admin.form.optional')}
        {...(values.positionId === undefined ? {} : { defaultValue: values.positionId })}
      />
    </FieldRow>
    {positionSlot}
    {choices.managers === undefined ? null : (
      <SelectInput
        name="managerEmploymentId"
        label={t('admin.employment.manager')}
        choices={choices.managers}
        placeholder={t('admin.form.optional')}
        hint={t('admin.employment.managerLead')}
        {...(values.managerEmploymentId === undefined
          ? {}
          : { defaultValue: values.managerEmploymentId })}
      />
    )}
  </>
);

export const JobFields = ({
  t,
  choices,
  chosen,
  fixedPerson = false,
  values = {},
  positionSlot = null,
}: {
  readonly t: Translate;
  readonly choices: JobChoices;
  readonly chosen: string | undefined;
  /** The person is already decided (New employee, step 2): carried, not chosen again. */
  readonly fixedPerson?: boolean;
  readonly values?: JobValues;
  /** Beside the position: New employee offers adding a missing position there. */
  readonly positionSlot?: ReactNode;
}): ReactNode => (
  <>
    <PersonField t={t} people={choices.people} chosen={chosen} fixed={fixedPerson} />
    <FieldRow>
      <SelectInput
        name="employmentTypeCode"
        label={t('admin.employment.type')}
        choices={EMPLOYMENT_TYPES.map((value) => ({
          value,
          label: t(`admin.employment.types.${value}`),
        }))}
        required
        defaultValue={values.employmentTypeCode ?? 'full-time'}
      />
      <TextInput
        name="startDate"
        type="date"
        label={t('admin.employment.startDate')}
        required
        defaultValue={values.startDate ?? today()}
      />
    </FieldRow>
    <ContractFields t={t} values={values} />
    {choices.grades === undefined || choices.grades.length === 0 ? null : (
      <SelectInput
        name="employmentClassCode"
        label={t('admin.grades.grade')}
        choices={choices.grades}
        placeholder={t('admin.form.optional')}
        hint={t('admin.grades.labelOnly')}
        {...(values.employmentClassCode === undefined
          ? {}
          : { defaultValue: values.employmentClassCode })}
      />
    )}
    <PlacementFields t={t} choices={choices} values={values} positionSlot={positionSlot} />
  </>
);
