import type { ReactNode } from 'react';
import type { EmploymentView } from '@work/employment/contracts';

import { employmentChoices, positionChoices, unitChoices } from '../shell/choices';
import {
  FieldRow,
  FormCard,
  InlineAction,
  SelectInput,
  TextAreaInput,
  TextInput,
  type Choice,
} from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';
import { SearchSelectInput } from '../shell/search-select';
import { SidePanel } from '../shell/side-panel';
import { today } from '../shell/page-context';
import { holds, type SessionProfile } from '../shell/session-profile';

import { changeEmploymentStatus, endEmployment, placeEmployment, setManager } from './actions';

/**
 * Managing one job from its record (C-2): place it, name its manager, activate or suspend it, end it.
 *
 * Each form appears only for somebody whose permissions the API would accept, and reads the lists it
 * offers (departments, positions, other jobs) as that person. The record above it is re-read after
 * every change, so what the page shows is always what the API now holds.
 */

/** The ways a job ends. Codes the company's own country rules interpret; the label is ours. */
export const END_REASONS = ['resignation', 'termination', 'end-of-contract', 'retirement', 'other'];

const reasonChoices = (t: Translate): Choice[] =>
  END_REASONS.map((value) => ({ value, label: t(`admin.employment.endReason.${value}`) }));

/** What the person may do to a job, from their grants. Asked once and used for both halves. */
const abilities = (profile: SessionProfile | undefined) => ({
  canPlace: holds(profile, 'employment.assignment.manage'),
  canManager: holds(profile, 'employment.reporting-line.manage'),
  canStatus: holds(profile, 'employment.employment.status.change'),
  canEnd: holds(profile, 'employment.employment.end'),
});

export interface ManageChoices {
  readonly units: readonly Choice[];
  readonly positions: readonly Choice[];
  readonly jobs: readonly Choice[];
}

/**
 * The lists the panel offers, read as the person and only for the forms they will see. Read by the
 * page before rendering, so the panel itself is an ordinary component.
 */
export const manageChoices = async (
  profile: SessionProfile | undefined,
  language: Language,
): Promise<ManageChoices> => {
  const { canPlace, canManager } = abilities(profile);
  const [units, positions, jobs] = await Promise.all([
    canPlace ? unitChoices(language) : Promise.resolve([]),
    canPlace ? positionChoices(language) : Promise.resolve([]),
    canManager ? employmentChoices(language) : Promise.resolve([]),
  ]);
  return { units, positions, jobs };
};

interface PanelProps {
  readonly t: Translate;
  readonly employment: EmploymentView;
  readonly back: string;
}

const StatusActions = ({ t, employment, back }: PanelProps): ReactNode => {
  const active = employment.status === 'active';
  return (
    <div className="flex flex-wrap items-center gap-2">
      <InlineAction
        action={changeEmploymentStatus}
        back={back}
        fields={{
          employmentId: employment.employmentId,
          status: active ? 'suspended' : 'active',
          expectedVersion: String(employment.version),
        }}
        label={t(active ? 'admin.employment.suspend' : 'admin.employment.activate')}
        variant={active ? 'outline' : 'default'}
      />
      <span className="text-xs text-muted-foreground">{t('admin.employment.statusHint')}</span>
    </div>
  );
};

const PlacementForm = ({
  t,
  employment,
  back,
  units,
  positions,
}: PanelProps & {
  readonly units: readonly Choice[];
  readonly positions: readonly Choice[];
}): ReactNode => {
  const placed = employment.assignment !== undefined;
  return (
    <FormCard
      title={t(placed ? 'admin.employment.transfer' : 'admin.employment.place')}
      description={t('admin.employment.placeLead')}
      action={placeEmployment}
      back={back}
      submitLabel={t('admin.form.save')}
    >
      <input type="hidden" name="employmentId" value={employment.employmentId} />
      <input type="hidden" name="mode" value={placed ? 'transfer' : 'place'} />
      {units.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('admin.employment.noUnits')}</p>
      ) : null}
      <FieldRow>
        {/* Opened on where the person is now, so HR changes the placement rather than guessing it. */}
        <SelectInput
          name="unitId"
          label={t('admin.employment.unit')}
          choices={units}
          required
          placeholder={t('admin.form.choose')}
          {...(employment.assignment === undefined
            ? {}
            : { defaultValue: employment.assignment.unitId })}
        />
        <SelectInput
          name="positionId"
          label={t('admin.employment.position')}
          choices={positions}
          placeholder={t('admin.form.optional')}
          {...(employment.assignment?.positionId === undefined
            ? {}
            : { defaultValue: employment.assignment.positionId })}
        />
      </FieldRow>
      <TextInput
        name="effectiveFrom"
        type="date"
        label={t('admin.form.effectiveFrom')}
        defaultValue={today()}
      />
    </FormCard>
  );
};

const ManagerForm = ({
  t,
  employment,
  back,
  jobs,
}: PanelProps & { readonly jobs: readonly Choice[] }): ReactNode => (
  <FormCard
    title={t('admin.employment.manager')}
    description={t('admin.employment.managerLead')}
    action={setManager}
    back={back}
    submitLabel={t('admin.form.save')}
  >
    <input type="hidden" name="employmentId" value={employment.employmentId} />
    <FieldRow>
      {/* Searchable (3 Dec): a company's whole workforce is too long a list to scroll. */}
      <SearchSelectInput
        name="managerEmploymentId"
        label={t('admin.employment.managerJob')}
        choices={jobs.filter((job) => job.value !== employment.employmentId)}
        required
        placeholder={t('admin.form.choose')}
        searchPlaceholder={t('admin.employment.managerSearch')}
        empty={t('admin.employment.managerNone')}
        {...(employment.managerEmploymentId === undefined
          ? {}
          : { defaultValue: employment.managerEmploymentId })}
      />
      <TextInput
        name="effectiveFrom"
        type="date"
        label={t('admin.form.effectiveFrom')}
        defaultValue={today()}
      />
    </FieldRow>
  </FormCard>
);

const EndForm = ({ t, employment, back }: PanelProps): ReactNode => (
  <FormCard
    title={t('admin.employment.end')}
    description={t('admin.employment.endLead')}
    action={endEmployment}
    back={back}
    submitLabel={t('admin.employment.endSubmit')}
  >
    <input type="hidden" name="employmentId" value={employment.employmentId} />
    <input type="hidden" name="expectedVersion" value={String(employment.version)} />
    <FieldRow>
      <TextInput name="endDate" type="date" label={t('admin.employment.endDate')} required />
      <SelectInput
        name="endReasonCode"
        label={t('admin.employment.endReasonLabel')}
        choices={reasonChoices(t)}
        required
        placeholder={t('admin.form.choose')}
      />
    </FieldRow>
    <TextAreaInput name="note" label={t('admin.form.note')} />
  </FormCard>
);

/** Each change opens in a side panel (owner 22 Dec 2026, one employee page). */
const ChangePanels = ({
  t,
  employment,
  back,
  canPlace,
  canManager,
  canEnd,
  choices,
}: PanelProps & {
  readonly canPlace: boolean;
  readonly canManager: boolean;
  readonly canEnd: boolean;
  readonly choices: ManageChoices;
}): ReactNode => {
  const panel = { t, employment, back };
  const placeKey =
    employment.assignment === undefined ? 'admin.employment.place' : 'admin.employment.transfer';
  return (
    <div className="flex flex-wrap gap-2">
      {canPlace ? (
        <SidePanel
          label={t(placeKey)}
          title={t(placeKey)}
          closeLabel={t('admin.confirmDelete.cancel')}
          wide
        >
          <PlacementForm {...panel} units={choices.units} positions={choices.positions} />
        </SidePanel>
      ) : null}
      {canManager ? (
        <SidePanel
          label={t('admin.employment.manager')}
          title={t('admin.employment.manager')}
          closeLabel={t('admin.confirmDelete.cancel')}
          wide
        >
          <ManagerForm {...panel} jobs={choices.jobs} />
        </SidePanel>
      ) : null}
      {canEnd ? (
        <SidePanel
          label={t('admin.employment.end')}
          title={t('admin.employment.end')}
          closeLabel={t('admin.confirmDelete.cancel')}
          variant="destructive"
          wide
        >
          <EndForm {...panel} />
        </SidePanel>
      ) : null}
    </div>
  );
};

export const ManageEmployment = ({
  t,
  employment,
  profile,
  back,
  choices,
}: PanelProps & {
  readonly profile: SessionProfile | undefined;
  readonly choices: ManageChoices;
}): ReactNode => {
  const { canPlace, canManager, canStatus, canEnd } = abilities(profile);
  const anything = canPlace || canManager || canStatus || canEnd;
  if (!anything || employment.status === 'ended') return null;
  const panel = { t, employment, back };

  return (
    <section className="flex flex-col gap-4" aria-labelledby="manage-employment">
      <h2 id="manage-employment" className="text-lg font-semibold">
        {t('admin.employment.manage')}
      </h2>
      {canStatus ? <StatusActions {...panel} /> : null}
      <ChangePanels {...panel} {...{ canPlace, canManager, canEnd, choices }} />
    </section>
  );
};
