import type { ReactNode } from 'react';
import { Button, Card } from '@munaxa/ui';

import { FieldRow, SelectInput, TextInput, type Choice } from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';
import { DAY_MINUTES } from './set-days-read';
import { setLeaveDays } from './set-days-actions';

/**
 * "Set leave days" on the leave set-up page (owner, 7 Dec 2026). First HR picks the person, the
 * type and the year and sees how many days the person has left; then HR enters the days they
 * should have, and that is what they get (not added on top).
 */

export interface PickedDays {
  readonly employmentId: string;
  readonly leaveTypeId: string;
  readonly onDate: string;
  /** Minutes left in that year now, or undefined when the balance could not be read. */
  readonly leftMinutes: number | undefined;
}

/** "Set leave days" with the person, and the type when known, already chosen (17 Dec 2026). */
export const setDaysHref = (
  language: Language,
  employmentId: string,
  leaveTypeId: string | undefined,
): string =>
  `${SET_DAYS_PAGE}?lang=${language}&employmentId=${encodeURIComponent(employmentId)}${
    leaveTypeId === undefined ? '' : `&leaveTypeId=${encodeURIComponent(leaveTypeId)}`
  }&onDate=${new Date().toISOString().slice(0, 10)}#set-days`;

/** Where the card lives. */
export const SET_DAYS_PAGE = '/leave/setup';

const daysOf = (minutes: number): string => String(Math.round((minutes / DAY_MINUTES) * 100) / 100);

const labelOf = (choices: readonly Choice[], value: string): string =>
  choices.find((choice) => choice.value === value)?.label ?? '';

export const SetDaysCard = ({
  t,
  language,
  back,
  types,
  jobs,
  picked,
  today,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
  readonly types: readonly Choice[];
  readonly jobs: readonly Choice[];
  readonly picked: PickedDays | undefined;
  readonly today: string;
}): ReactNode => (
  <Card id="set-days" className="flex scroll-mt-24 flex-col gap-4 p-6">
    <div className="flex flex-col gap-1">
      <h2 className="text-lg font-medium">{t('admin.setDays.title')}</h2>
      <p className="text-sm text-muted-foreground">{t('admin.setDays.lead')}</p>
    </div>
    <form method="get" action="/leave/setup#set-days" className="flex flex-col gap-4">
      <input type="hidden" name="lang" value={language} />
      <FieldRow>
        <SelectInput
          name="employmentId"
          label={t('admin.leaveSetup.employee')}
          choices={jobs}
          required
          placeholder={t('admin.form.choose')}
          defaultValue={picked?.employmentId ?? ''}
        />
        <SelectInput
          name="leaveTypeId"
          label={t('admin.leaveSetup.type')}
          choices={types}
          required
          placeholder={t('admin.form.choose')}
          defaultValue={picked?.leaveTypeId ?? ''}
        />
      </FieldRow>
      <TextInput
        name="onDate"
        type="date"
        label={t('admin.leaveSetup.year')}
        hint={t('admin.leaveSetup.yearHint')}
        required
        defaultValue={picked?.onDate ?? today}
      />
      <div>
        <Button type="submit" variant="outline">
          {t('admin.setDays.show')}
        </Button>
      </div>
    </form>
    {picked === undefined ? null : <SetForm t={t} back={back} picked={picked} jobs={jobs} />}
  </Card>
);

const SetForm = ({
  t,
  back,
  picked,
  jobs,
}: {
  readonly t: Translate;
  readonly back: string;
  readonly picked: PickedDays;
  readonly jobs: readonly Choice[];
}): ReactNode => {
  if (picked.leftMinutes === undefined) {
    return <p className="text-sm text-destructive">{t('admin.setDays.unreadable')}</p>;
  }
  const now = daysOf(picked.leftMinutes);
  return (
    <form action={setLeaveDays} className="flex flex-col gap-4 border-t pt-4">
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="employmentId" value={picked.employmentId} />
      <input type="hidden" name="leaveTypeId" value={picked.leaveTypeId} />
      <input type="hidden" name="onDate" value={picked.onDate} />
      <p className="text-base">
        {t('admin.setDays.hasNow')
          .replace('{name}', labelOf(jobs, picked.employmentId))
          .replace('{days}', now)
          .replace('{year}', picked.onDate.slice(0, 4))}
      </p>
      <TextInput
        name="days"
        type="number"
        label={t('admin.setDays.days')}
        hint={t('admin.setDays.daysHint')}
        required
        defaultValue={now}
        inputMode="decimal"
      />
      <div>
        <Button type="submit">{t('admin.setDays.save')}</Button>
      </div>
    </form>
  );
};
