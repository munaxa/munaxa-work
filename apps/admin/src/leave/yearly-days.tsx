import type { ReactNode } from 'react';
import { Card } from '@munaxa/ui';
import type { LeavePolicyView } from '@work/leave/contracts';

import { FieldRow, FormCard, InlineAction, SelectInput, TextInput } from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';
import { ColorChip } from './palette';
import { endCarriedDays, setYearlyDays, startLeaveYear } from './yearly-actions';

/**
 * Yearly leave days on the leave set-up page (owner asks, 7 Dec 2026): days a year by years of
 * service and the carry-over, set by the HR manager, and starting a leave year (HR). Only rules of
 * leave types counted in days, because hours are not given yearly.
 */

const DAY_MINUTES = 480;
const BAND_ROWS = 5;
const SUGGESTED = [
  { fromYears: 0, minutes: 14 * DAY_MINUTES },
  { fromYears: 5, minutes: 21 * DAY_MINUTES },
];

const daysOf = (minutes: number): string => String(Math.round((minutes / DAY_MINUTES) * 10) / 10);

interface Props {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
}

const BandChips = ({ t, policy }: { readonly t: Translate; readonly policy: LeavePolicyView }) =>
  policy.serviceBands === undefined || policy.serviceBands.length === 0 ? (
    <p className="text-sm text-muted-foreground">{t('admin.yearly.noBands')}</p>
  ) : (
    <div className="flex flex-wrap gap-2">
      {policy.serviceBands.map((band) => (
        <ColorChip
          key={band.fromYears}
          seed="yearly-band"
          label={t('admin.yearly.band')
            .replace('{years}', String(band.fromYears))
            .replace('{days}', daysOf(band.minutes))}
        />
      ))}
    </div>
  );

const carryText = (t: Translate, policy: LeavePolicyView): string => {
  if (policy.carryOverMethod === 'none') return t('admin.yearly.carry.none');

  const amount =
    policy.carryOverMethod === 'capped_minutes' && policy.carryOverCapMinutes !== undefined
      ? t('admin.yearly.carry.upTo').replace('{days}', daysOf(policy.carryOverCapMinutes))
      : t('admin.yearly.carry.all');
  const until =
    policy.carryOverExpiryMonths === undefined
      ? t('admin.yearly.until.yearEnd')
      : t('admin.yearly.until.months').replace('{months}', String(policy.carryOverExpiryMonths));

  return `${amount} ${until}`;
};

const BandFields = ({ t, policy }: { readonly t: Translate; readonly policy: LeavePolicyView }) => {
  const bands =
    policy.serviceBands !== undefined && policy.serviceBands.length > 0
      ? policy.serviceBands
      : SUGGESTED;

  return (
    <div className="flex flex-col gap-2">
      {Array.from({ length: BAND_ROWS }, (_, index) => {
        const band = bands[index];
        return (
          <FieldRow key={index}>
            <TextInput
              name={`fromYears${String(index)}`}
              type="number"
              inputMode="numeric"
              label={t('admin.yearly.fromYears')}
              {...(band === undefined ? {} : { defaultValue: String(band.fromYears) })}
            />
            <TextInput
              name={`days${String(index)}`}
              type="number"
              inputMode="decimal"
              label={t('admin.yearly.days')}
              {...(band === undefined ? {} : { defaultValue: daysOf(band.minutes) })}
            />
          </FieldRow>
        );
      })}
    </div>
  );
};

const CarryFields = ({
  t,
  policy,
}: {
  readonly t: Translate;
  readonly policy: LeavePolicyView;
}) => (
  <FieldRow>
    <SelectInput
      name="carryOverMethod"
      label={t('admin.yearly.carryLabel')}
      required
      defaultValue={policy.carryOverMethod === 'none' ? 'unlimited' : policy.carryOverMethod}
      choices={[
        { value: 'unlimited', label: t('admin.yearly.carry.all') },
        { value: 'capped_minutes', label: t('admin.yearly.carry.capped') },
        { value: 'none', label: t('admin.yearly.carry.none') },
      ]}
    />
    <TextInput
      name="carryOverCapDays"
      type="number"
      inputMode="decimal"
      label={t('admin.yearly.capDays')}
      {...(policy.carryOverCapMinutes === undefined
        ? {}
        : { defaultValue: daysOf(policy.carryOverCapMinutes) })}
    />
    <TextInput
      name="carryOverExpiryMonths"
      type="number"
      inputMode="numeric"
      label={t('admin.yearly.months')}
      hint={t('admin.yearly.monthsHint')}
      {...(policy.carryOverExpiryMonths === undefined
        ? {}
        : { defaultValue: String(policy.carryOverExpiryMonths) })}
    />
  </FieldRow>
);

const StartYear = ({
  t,
  back,
  policy,
}: {
  readonly t: Translate;
  readonly back: string;
  readonly policy: LeavePolicyView;
}): ReactNode => {
  const thisYear = new Date().getUTCFullYear();

  return (
    <FormCard
      title={t('admin.yearly.startTitle')}
      description={t('admin.yearly.startLead')}
      action={startLeaveYear}
      back={back}
      submitLabel={t('admin.yearly.start')}
    >
      <input type="hidden" name="leavePolicyId" value={policy.leavePolicyId} />
      <input type="hidden" name="startMonth" value={String(policy.leaveYearStartMonth ?? 1)} />
      <input type="hidden" name="startDay" value={String(policy.leaveYearStartDay ?? 1)} />
      <SelectInput
        name="year"
        label={t('admin.yearly.year')}
        required
        defaultValue={String(thisYear)}
        choices={[thisYear, thisYear - 1].map((year) => ({
          value: String(year),
          label: String(year),
        }))}
      />
    </FormCard>
  );
};

const PolicyYearly = ({
  t,
  language,
  back,
  policy,
  canManage,
  canRun,
}: Props & {
  readonly policy: LeavePolicyView;
  readonly canManage: boolean;
  readonly canRun: boolean;
}): ReactNode => (
  <Card className="flex flex-col gap-4 border-t-4 border-t-emerald-500 p-6">
    <div className="flex flex-col gap-1">
      <h3 className="text-base font-medium">{policy.name[language]}</h3>
      <BandChips t={t} policy={policy} />
      <p className="text-sm text-muted-foreground">{carryText(t, policy)}</p>
    </div>
    {canManage ? (
      <FormCard
        title={t('admin.yearly.formTitle')}
        description={t('admin.yearly.formLead')}
        action={setYearlyDays}
        back={back}
        submitLabel={t('admin.yearly.save')}
      >
        <input type="hidden" name="leavePolicyId" value={policy.leavePolicyId} />
        <input type="hidden" name="expectedVersion" value={String(policy.version)} />
        <BandFields t={t} policy={policy} />
        <CarryFields t={t} policy={policy} />
      </FormCard>
    ) : null}
    {canRun && policy.serviceBands !== undefined && policy.serviceBands.length > 0 ? (
      <StartYear t={t} back={back} policy={policy} />
    ) : null}
    {canRun && policy.carryOverExpiryMonths !== undefined ? (
      <div>
        <InlineAction
          action={endCarriedDays}
          back={back}
          fields={{ leavePolicyId: policy.leavePolicyId }}
          label={t('admin.yearly.endCarried')}
        />
      </div>
    ) : null}
  </Card>
);

/** Every published rule of a leave type counted in days. Nothing when there is none. */
export const YearlyDays = ({
  policies,
  units,
  canManage,
  canRun,
  ...props
}: Props & {
  readonly policies: readonly LeavePolicyView[];
  readonly units: ReadonlyMap<string, string>;
  readonly canManage: boolean;
  readonly canRun: boolean;
}): ReactNode => {
  const daily = policies.filter(
    (policy) => policy.status === 'published' && units.get(policy.leaveTypeId) === 'days',
  );

  if (daily.length === 0 || !(canManage || canRun)) return null;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-medium">{props.t('admin.yearly.title')}</h2>
        <p className="text-sm text-muted-foreground">{props.t('admin.yearly.lead')}</p>
      </div>
      {daily.map((policy) => (
        <PolicyYearly
          key={policy.leavePolicyId}
          {...props}
          policy={policy}
          canManage={canManage}
          canRun={canRun}
        />
      ))}
    </section>
  );
};
