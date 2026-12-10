import type { ReactNode } from 'react';

import { monthOf } from '../attendance/time';
import type { LeaveRequestView } from '../leave/views';
import { Icon } from '../shell/icons';
import type { Language, Translate } from '../shell/locale';
import { Panel } from '../shell/page-parts';
import { tabHref } from '../shell/portal-tabs';
import { WAITING } from './figures';

/** Every date a request covers, from its first to its last day. */
const datesOf = (request: LeaveRequestView): readonly string[] => {
  const out: string[] = [];
  const end = Date.parse(`${request.toDate}T00:00:00Z`);

  for (
    let at = Date.parse(`${request.fromDate}T00:00:00Z`);
    at <= end && out.length < 370;
    at += 86_400_000
  ) {
    out.push(new Date(at).toISOString().slice(0, 10));
  }
  return out;
};

/** Short weekday names from Sunday, with Latin digits in both languages. */
const weekdaysIn = (locale: string): readonly string[] =>
  Array.from({ length: 7 }, (_, index) =>
    new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(
      new Date(Date.UTC(2026, 10, 1 + index)),
    ),
  );

const dayClass = (date: string, today: string, approved: boolean, waiting: boolean): string => {
  const fill = approved
    ? 'bg-primary font-semibold text-primary-foreground'
    : waiting
      ? 'border-2 border-dashed border-primary font-semibold text-primary'
      : '';
  const ring = date === today ? 'ring-2 ring-primary ring-offset-2 ring-offset-card' : '';

  return `mx-auto flex size-8 items-center justify-center rounded-full ${fill} ${ring}`;
};

/** One day of the month, filled when on approved leave and outlined while leave waits. */
const Day = ({
  date,
  today,
  approved,
  waiting,
  t,
}: {
  readonly date: string;
  readonly today: string;
  readonly approved: boolean;
  readonly waiting: boolean;
  readonly t: Translate;
}): ReactNode => {
  const label = approved ? t('ui.home.onLeave') : waiting ? t('ui.home.leaveWaiting') : undefined;

  return (
    <span title={label} className={dayClass(date, today, approved, waiting)}>
      {Number(date.slice(8))}
      {label === undefined ? null : <span className="sr-only">{label}</span>}
    </span>
  );
};

const Legend = ({ t }: { readonly t: Translate }): ReactNode => (
  <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
    <span className="flex items-center gap-1.5">
      <span aria-hidden="true" className="size-3 rounded-full bg-primary" />
      {t('ui.home.onLeave')}
    </span>
    <span className="flex items-center gap-1.5">
      <span
        aria-hidden="true"
        className="size-3 rounded-full border-2 border-dashed border-primary"
      />
      {t('ui.home.leaveWaiting')}
    </span>
  </div>
);

/** The month's name with links to the month before and after. */
const MonthSwitch = ({
  title,
  previous,
  next,
  t,
}: {
  readonly title: string;
  readonly previous: string;
  readonly next: string;
  readonly t: Translate;
}): ReactNode => (
  <div className="flex items-center justify-between">
    <a
      href={previous}
      aria-label={t('attendance.previous')}
      className="rounded-lg p-1.5 hover:bg-muted"
    >
      <Icon name="chevronEnd" size={18} className="rotate-180 rtl:rotate-0" />
    </a>
    <p className="font-semibold">{title}</p>
    <a href={next} aria-label={t('attendance.next')} className="rounded-lg p-1.5 hover:bg-muted">
      <Icon name="chevronEnd" size={18} className="rtl:rotate-180" />
    </a>
  </div>
);

/**
 * A month of the reader's own leave: approved days filled, days still waiting outlined, today
 * ringed. Weeks start on Sunday, as the working week does in Jordan.
 */
export const LeaveCalendar = ({
  requests,
  month,
  today,
  t,
  language,
}: {
  readonly requests: readonly LeaveRequestView[];
  readonly month: string | undefined;
  readonly today: string;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  const span = monthOf(month, today);
  const approved = new Set(requests.filter((one) => one.state === 'approved').flatMap(datesOf));
  const waiting = new Set(requests.filter((one) => WAITING.has(one.state)).flatMap(datesOf));
  const first = new Date(`${span.month}-01T00:00:00Z`);
  const locale = `${language}-u-nu-latn`;
  const title = new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(first);
  const link = (to: string): string => `${tabHref('home', language)}&cal=${to}`;
  const dates = Array.from(
    { length: Number(span.to.slice(8)) },
    (_, index) => `${span.month}-${String(index + 1).padStart(2, '0')}`,
  );

  return (
    <Panel icon="calendar" title={t('ui.home.leaveCalendar')}>
      <MonthSwitch title={title} previous={link(span.previous)} next={link(span.next)} t={t} />
      <div className="grid grid-cols-7 gap-1 text-center text-sm" role="grid" aria-label={title}>
        {weekdaysIn(locale).map((name) => (
          <span key={name} className="pb-1 text-xs text-muted-foreground">
            {name}
          </span>
        ))}
        {Array.from({ length: first.getUTCDay() }, (_, index) => (
          <span key={`blank-${String(index)}`} />
        ))}
        {dates.map((date) => (
          <Day
            key={date}
            date={date}
            today={today}
            approved={approved.has(date)}
            waiting={waiting.has(date)}
            t={t}
          />
        ))}
      </div>
      <Legend t={t} />
    </Panel>
  );
};
