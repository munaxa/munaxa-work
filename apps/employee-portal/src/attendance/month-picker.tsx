import type { ReactNode } from 'react';

import type { Language, Translate } from '../shell/locale';
import { tabHref } from '../shell/portal-tabs';

/** How many years back the year list goes. */
const YEARS_BACK = 5;

const selectClass = 'rounded-lg border border-border bg-background px-3 py-1.5';

/**
 * A month and a year to choose, instead of stepping back one month at a time (owner, 8 Dec 2026).
 * A plain GET form: it works without JavaScript and keeps the address.
 */
export const MonthPicker = ({
  shown,
  today,
  t,
  language,
}: {
  readonly shown: string;
  readonly today: string;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  const [shownYear, shownMonth] = shown.split('-') as [string, string];
  const thisYear = Number(today.slice(0, 4));
  const monthName = new Intl.DateTimeFormat(language === 'ar' ? 'ar-JO' : 'en-GB', {
    month: 'long',
    timeZone: 'UTC',
  });
  const months = Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, '0'));
  const years = Array.from({ length: YEARS_BACK + 1 }, (_, index) => String(thisYear - index));

  return (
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
      <select id="attendance-month" name="m" defaultValue={shownMonth} className={selectClass}>
        {months.map((value) => (
          <option key={value} value={value}>
            {monthName.format(new Date(Date.UTC(2026, Number(value) - 1, 1)))}
          </option>
        ))}
      </select>
      <label className="sr-only" htmlFor="attendance-year">
        {t('attendance.chooseYear')}
      </label>
      <select id="attendance-year" name="y" defaultValue={shownYear} className={selectClass}>
        {years.map((year) => (
          <option key={year} value={year}>
            {year}
          </option>
        ))}
      </select>
      <button
        type="submit"
        className="rounded-lg border border-border px-3 py-1.5 font-semibold hover:text-primary"
      >
        {t('attendance.show')}
      </button>
    </form>
  );
};
