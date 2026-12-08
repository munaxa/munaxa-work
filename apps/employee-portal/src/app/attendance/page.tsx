import { Section } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { MyDays, RecentPunches } from '../../attendance/my-days';
import { monthOf } from '../../attendance/time';
import type { OwnAttendance } from '../../attendance/views';
import { apiGet } from '../../shell/api';
import { mePage, single, type MeContext } from '../../shell/me-page';
import { tabHref } from '../../shell/portal-tabs';

/**
 * The reader's own clock-ins (owner ask 7 Dec 2026: "a tab for attendance history to show my clock
 * in"): a month of days, one month at a time, and the latest punches. Never a location.
 */
/** How many years back the year list goes. */
const YEARS_BACK = 5;

/**
 * The month asked for: `y` and `m` from the month and year lists, or the older `month=YYYY-MM`
 * link. Anything else is dropped and the current month is shown (`monthOf` checks the shape).
 */
const chosenMonth = (parameters: MeContext['parameters']): string | undefined => {
  const year = single(parameters['y']);
  const month = single(parameters['m']);

  if (year !== undefined && month !== undefined) return `${year}-${month}`;
  return single(parameters['month']);
};

const AttendancePage = async ({ t, language, parameters }: MeContext): Promise<ReactNode> => {
  const today = new Date().toISOString().slice(0, 10);
  const span = monthOf(chosenMonth(parameters), today);
  const answer = await apiGet<OwnAttendance>(`/me/attendance?from=${span.from}&to=${span.to}`);

  if (answer.kind !== 'ok') {
    return (
      <Section title={t('attendance.heading')}>
        <p className="text-sm text-muted-foreground">
          {answer.kind === 'forbidden' ? t('attendance.notOffered') : t('portal.state.unavailable')}
        </p>
      </Section>
    );
  }
  const [shownYear, shownMonth] = span.month.split('-') as [string, string];
  const thisYear = Number(today.slice(0, 4));
  const monthName = new Intl.DateTimeFormat(language === 'ar' ? 'ar-JO' : 'en-GB', {
    month: 'long',
    timeZone: 'UTC',
  });
  const selectClass = 'rounded-lg border border-border bg-background px-3 py-1.5';

  return (
    <>
      <Section title={t('attendance.recent')}>
        <RecentPunches
          punches={answer.value.recentPunches}
          zone={answer.value.zone}
          t={t}
          language={language}
        />
      </Section>
      <Section
        title={t('attendance.heading')}
        description={t('attendance.month', { month: span.month })}
        actions={
          // A month and a year to choose, instead of stepping back one month at a time (owner,
          // 8 Dec 2026). A plain GET form: it works without JavaScript and keeps the address.
          <form
            method="get"
            action={tabHref('attendance', language).split('?')[0]}
            className="flex flex-wrap items-center gap-2 text-sm"
            aria-label={t('attendance.months')}
          >
            <input type="hidden" name="lang" value={language} />
            <label className="sr-only" htmlFor="attendance-month">
              {t('attendance.chooseMonth')}
            </label>
            <select
              id="attendance-month"
              name="m"
              defaultValue={shownMonth}
              className={selectClass}
            >
              {Array.from({ length: 12 }, (_, index) => {
                const value = String(index + 1).padStart(2, '0');
                return (
                  <option key={value} value={value}>
                    {monthName.format(new Date(Date.UTC(2026, index, 1)))}
                  </option>
                );
              })}
            </select>
            <label className="sr-only" htmlFor="attendance-year">
              {t('attendance.chooseYear')}
            </label>
            <select id="attendance-year" name="y" defaultValue={shownYear} className={selectClass}>
              {Array.from({ length: YEARS_BACK + 1 }, (_, index) => String(thisYear - index)).map(
                (year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ),
              )}
            </select>
            <button
              type="submit"
              className="rounded-lg border border-border px-3 py-1.5 font-semibold hover:text-primary"
            >
              {t('attendance.show')}
            </button>
          </form>
        }
      >
        <MyDays attendance={answer.value} t={t} language={language} />
      </Section>
    </>
  );
};

export default mePage('attendance', AttendancePage);
