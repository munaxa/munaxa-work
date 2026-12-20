import type { ReactNode } from 'react';
import type { OrganizationCalendarView } from '@work/organization/contracts';

import { saveWeekend } from '../organization/week-actions';
import { CheckboxInput, FormCard } from '../shell/form-kit';
import type { Translate } from '../shell/locale';

/**
 * The company weekend on the leave set-up screen (owner ask, 7 Dec 2026): the HR manager ticks the
 * days nobody works, and leave never counts them. Jordan is Friday and Saturday; some companies
 * rest on Friday only. It is the company working week seen from the other side, so the
 * organisation set-up screen shows the same answer.
 */

/** ISO weekdays from Sunday, because a Jordanian week starts on Sunday. */
const WEEK_FROM_SUNDAY = [7, 1, 2, 3, 4, 5, 6] as const;
/** Friday and Saturday: the usual Jordanian weekend, offered before anything is saved. */
const JORDAN_WEEKEND: readonly number[] = [5, 6];

export const weekendOf = (calendar: OrganizationCalendarView | undefined): readonly number[] =>
  calendar === undefined
    ? JORDAN_WEEKEND
    : WEEK_FROM_SUNDAY.filter((day) => !calendar.workingDays.includes(day));

export const WeekendCard = ({
  t,
  back,
  calendar,
  canChange,
  yearStart,
}: {
  readonly t: Translate;
  readonly back: string;
  readonly calendar: OrganizationCalendarView | undefined;
  readonly canChange: boolean;
  readonly yearStart: string;
}): ReactNode => {
  const weekend = weekendOf(calendar);

  if (!canChange) {
    return (
      <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
        <h2 className="text-lg font-medium">{t('admin.weekend.title')}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {calendar === undefined
            ? t('admin.weekend.notSet')
            : weekend.map((day) => t(`admin.org.weekday.${String(day)}`)).join(' · ')}
        </p>
      </section>
    );
  }
  return (
    <FormCard
      title={t('admin.weekend.title')}
      description={t('admin.weekend.lead')}
      action={saveWeekend}
      back={back}
      submitLabel={t('admin.weekend.save')}
    >
      <input type="hidden" name="calendarId" value={calendar?.id ?? ''} />
      <input type="hidden" name="expectedVersion" value={String(calendar?.version ?? 0)} />
      <input type="hidden" name="timeZone" value={calendar?.timeZone ?? 'Asia/Amman'} />
      <input type="hidden" name="effectiveFrom" value={yearStart} />
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">{t('admin.weekend.days')}</legend>
        <div className="flex flex-wrap gap-4">
          {WEEK_FROM_SUNDAY.map((day) => (
            <CheckboxInput
              key={day}
              name="weekendDays"
              value={String(day)}
              label={t(`admin.org.weekday.${String(day)}`)}
              defaultChecked={weekend.includes(day)}
            />
          ))}
        </div>
      </fieldset>
    </FormCard>
  );
};
