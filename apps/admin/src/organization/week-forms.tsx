import type { ReactNode } from 'react';
import { Card } from '@munaxa/ui';
import type { OrganizationCalendarView } from '@work/organization/contracts';

import { ConfirmDelete } from '../shell/confirm-delete';
import { formatDate } from '../shell/format';
import { BilingualInput, CheckboxInput, FormCard, TextInput } from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';

import { amendWorkingWeek, defineWorkingWeek, recordHoliday, removeHoliday } from './week-actions';

/**
 * The working week and public holidays on the company set-up screen.
 *
 * Leave is counted in working days against this calendar, so it is a set-up step rather than a
 * setting somebody finds later: without it, every leave request is refused.
 */

/** ISO weekdays, shown from Sunday because a Jordanian week starts on Sunday. */
const WEEK_FROM_SUNDAY = [7, 1, 2, 3, 4, 5, 6] as const;
/** Sunday to Thursday: the usual Jordanian working week, and only a starting point. */
const JORDAN_WEEK: readonly number[] = [7, 1, 2, 3, 4];

export interface Holiday {
  readonly onDate: string;
  readonly name?: Readonly<Record<string, string>>;
}

/** The company-wide calendar, if there is one: no unit, and the one in force longest. */
export const companyCalendar = (
  calendars: readonly OrganizationCalendarView[] | undefined,
): OrganizationCalendarView | undefined =>
  (calendars ?? []).find(
    (calendar) => calendar.unitId === undefined && calendar.status === 'active',
  );

const WeekdayBoxes = ({
  t,
  checked,
}: {
  readonly t: Translate;
  readonly checked: readonly number[];
}): ReactNode => (
  <fieldset className="flex flex-col gap-2">
    <legend className="text-sm font-medium">{t('admin.org.workingDays')}</legend>
    <div className="flex flex-wrap gap-4">
      {WEEK_FROM_SUNDAY.map((day) => (
        <CheckboxInput
          key={day}
          name="workingDays"
          value={String(day)}
          label={t(`admin.org.weekday.${String(day)}`)}
          defaultChecked={checked.includes(day)}
        />
      ))}
    </div>
  </fieldset>
);

export const WorkingWeekForm = ({
  t,
  back,
  calendar,
  timeZone,
  yearStart,
}: {
  readonly t: Translate;
  readonly back: string;
  readonly calendar: OrganizationCalendarView | undefined;
  readonly timeZone: string;
  readonly yearStart: string;
}): ReactNode =>
  calendar === undefined ? (
    <FormCard
      title={t('admin.org.week')}
      description={t('admin.org.weekLead')}
      action={defineWorkingWeek}
      back={back}
      submitLabel={t('admin.form.save')}
    >
      <input type="hidden" name="timeZone" value={timeZone} />
      <WeekdayBoxes t={t} checked={JORDAN_WEEK} />
      <TextInput
        name="effectiveFrom"
        type="date"
        label={t('admin.org.weekFrom')}
        defaultValue={yearStart}
        required
      />
    </FormCard>
  ) : (
    <FormCard
      title={t('admin.org.week')}
      description={t('admin.org.weekLead')}
      action={amendWorkingWeek}
      back={back}
      submitLabel={t('admin.form.save')}
    >
      <input type="hidden" name="calendarId" value={calendar.id} />
      <input type="hidden" name="expectedVersion" value={String(calendar.version)} />
      <WeekdayBoxes t={t} checked={calendar.workingDays} />
    </FormCard>
  );

const HolidayList = ({
  t,
  back,
  language,
  calendarId,
  holidays,
}: {
  readonly t: Translate;
  readonly back: string;
  readonly language: Language;
  readonly calendarId: string;
  readonly holidays: readonly Holiday[];
}): ReactNode =>
  holidays.length === 0 ? (
    <p className="text-sm text-muted-foreground">{t('admin.org.noHolidays')}</p>
  ) : (
    <ul className="flex flex-col gap-2">
      {holidays.map((holiday) => (
        <li
          key={holiday.onDate}
          className="flex flex-wrap items-center justify-between gap-2 text-sm"
        >
          <span>
            <bdi>{formatDate(holiday.onDate, language)}</bdi> ·{' '}
            {holiday.name?.[language] ?? holiday.name?.en ?? ''}
          </span>
          <ConfirmDelete
            action={removeHoliday}
            fields={{ back, calendarId, onDate: holiday.onDate }}
            label={t('admin.org.removeHoliday')}
            title={t('admin.confirmDelete.holidayTitle')}
            message={t('admin.confirmDelete.holidayMessage')}
            confirm={t('admin.confirmDelete.yes')}
            cancel={t('admin.confirmDelete.cancel')}
          />
        </li>
      ))}
    </ul>
  );

export const HolidaysCard = ({
  t,
  back,
  language,
  calendarId,
  holidays,
}: {
  readonly t: Translate;
  readonly back: string;
  readonly language: Language;
  readonly calendarId: string;
  readonly holidays: readonly Holiday[];
}): ReactNode => (
  <Card className="flex flex-col gap-4 p-6">
    <h2 className="text-lg font-medium">{t('admin.org.holidays')}</h2>
    <HolidayList
      t={t}
      back={back}
      language={language}
      calendarId={calendarId}
      holidays={holidays}
    />
    <FormCard
      title={t('admin.org.addHoliday')}
      action={recordHoliday}
      back={back}
      submitLabel={t('admin.org.addHoliday')}
    >
      <input type="hidden" name="calendarId" value={calendarId} />
      <TextInput name="onDate" type="date" label={t('admin.org.holidayDate')} required />
      <BilingualInput name="name" label={t('admin.org.holidayName')} language={language} />
    </FormCard>
  </Card>
);

/** The working week, then (once it exists) its public holidays. */
export const CompanyWeek = ({
  t,
  back,
  language,
  calendar,
  holidays,
  timeZone,
}: {
  readonly t: Translate;
  readonly back: string;
  readonly language: Language;
  readonly calendar: OrganizationCalendarView | undefined;
  readonly holidays: readonly Holiday[];
  readonly timeZone: string;
}): ReactNode => (
  <>
    <WorkingWeekForm
      t={t}
      back={back}
      calendar={calendar}
      timeZone={timeZone}
      yearStart={`${String(new Date().getUTCFullYear())}-01-01`}
    />
    {calendar === undefined ? null : (
      <HolidaysCard
        t={t}
        back={back}
        language={language}
        calendarId={calendar.id}
        holidays={holidays}
      />
    )}
  </>
);
