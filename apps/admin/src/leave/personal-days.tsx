import type { ReactNode } from 'react';
import type { LeaveTypeView } from '@work/leave/contracts';

import { FormCard, InlineAction, SelectInput, TextInput } from '../shell/form-kit';
import type { Translate } from '../shell/locale';
import { clearPersonalDays, setPersonalDays } from './yearly-actions';

/**
 * One person's own yearly days, on their leave standing (owner ask, 7 Dec 2026: "with ability to
 * adjust individual employee"). Used instead of the years-of-service bands when the year's days
 * are given; behind `leave.adjust`, like moving a balance by hand.
 */

export interface PersonalDaysView {
  readonly employmentId: string;
  readonly leaveTypeId: string;
  readonly minutesPerYear: number;
  readonly note: string;
}

const DAY_MINUTES = 480;

const daysOf = (minutes: number): string => String(Math.round((minutes / DAY_MINUTES) * 10) / 10);

const SetList = ({
  t,
  back,
  rows,
  names,
}: {
  readonly t: Translate;
  readonly back: string;
  readonly rows: readonly PersonalDaysView[];
  readonly names: ReadonlyMap<string, string>;
}): ReactNode =>
  rows.length === 0 ? (
    <p className="text-sm text-muted-foreground">{t('admin.personalDays.none')}</p>
  ) : (
    <ul className="flex flex-col gap-2">
      {rows.map((row) => (
        <li
          key={row.leaveTypeId}
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm dark:border-emerald-700 dark:bg-emerald-950"
        >
          <span>
            <strong>{names.get(row.leaveTypeId) ?? t('admin.advance.aType')}</strong>
            {' · '}
            {t('admin.personalDays.perYear').replace('{days}', daysOf(row.minutesPerYear))}
            {' · '}
            <span className="text-muted-foreground">{row.note}</span>
          </span>
          <InlineAction
            action={clearPersonalDays}
            back={back}
            fields={{ employmentId: row.employmentId, leaveTypeId: row.leaveTypeId }}
            label={t('admin.personalDays.clear')}
          />
        </li>
      ))}
    </ul>
  );

export const PersonalDays = ({
  t,
  back,
  employmentId,
  rows,
  types,
  names,
}: {
  readonly t: Translate;
  readonly back: string;
  readonly employmentId: string;
  readonly rows: readonly PersonalDaysView[];
  readonly types: readonly LeaveTypeView[];
  readonly names: ReadonlyMap<string, string>;
}): ReactNode => (
  <section className="flex flex-col gap-4">
    <div className="flex flex-col gap-1">
      <h2 className="text-lg font-medium">{t('admin.personalDays.title')}</h2>
      <p className="text-sm text-muted-foreground">{t('admin.personalDays.lead')}</p>
    </div>
    <SetList t={t} back={back} rows={rows} names={names} />
    <FormCard
      title={t('admin.personalDays.set')}
      action={setPersonalDays}
      back={back}
      submitLabel={t('admin.personalDays.save')}
    >
      <input type="hidden" name="employmentId" value={employmentId} />
      <SelectInput
        name="leaveTypeId"
        label={t('admin.advance.type')}
        required
        choices={types
          .filter((type) => type.unit === 'days' && type.status === 'published')
          .map((type) => ({
            value: type.leaveTypeId,
            label: names.get(type.leaveTypeId) ?? type.code,
          }))}
      />
      <TextInput
        name="days"
        type="number"
        inputMode="decimal"
        label={t('admin.personalDays.days')}
        required
      />
      <TextInput name="note" label={t('admin.advance.note')} required />
    </FormCard>
  </section>
);
