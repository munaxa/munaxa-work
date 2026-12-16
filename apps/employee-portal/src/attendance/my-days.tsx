import type { ReactNode } from 'react';

import type { Language, Translate } from '../shell/locale';
import { Icon, type IconName } from '../shell/icons';
import { Empty, Panel, StatusPill } from '../shell/page-parts';
import { clockTime, dayLabel, duration } from './time';
import { dayStatusOf, todayActivity } from './today';
import type { OwnAttendance, OwnDay, OwnFix, OwnMissedPunch, OwnPunch } from './views';

/** A state the catalogue has no words for is shown as the system wrote it, never as a key. */
const translated = (t: Translate, key: string, fallback: string): string => {
  const text = t(key);
  return text === key ? fallback.replace(/_/g, ' ') : text;
};

/**
 * The reader's own days in a month (owner mockup "My Clock-ins", 10 Dec 2026): first clock-in,
 * last clock-out, time worked and what the day was, newest first. A day with a clock-in is never
 * called absent: today it is "at work", on a day that is over "no clock-out".
 */
export const MyDays = ({
  attendance,
  t,
  language,
}: {
  readonly attendance: OwnAttendance;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  const days = [...attendance.days]
    .filter((day) => day.attendanceDate <= attendance.today)
    .reverse();
  const missed = new Set((attendance.missedPunches ?? []).map((one) => one.attendanceDate));

  if (days.length === 0) return <Empty icon="calendar">{t('attendance.noDays')}</Empty>;
  return (
    <div className="overflow-x-auto">
      <table className="me-table">
        <thead>
          <tr>
            <th scope="col">{t('attendance.date')}</th>
            <th scope="col">{t('attendance.in')}</th>
            <th scope="col">{t('attendance.out')}</th>
            <th scope="col">{t('attendance.worked')}</th>
            <th scope="col">{t('attendance.state')}</th>
          </tr>
        </thead>
        <tbody>
          {days.map((day) => (
            <DayRow
              key={day.attendanceDate}
              day={day}
              attendance={attendance}
              missed={missed}
              t={t}
              language={language}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
};

/** One of the reader's days: times, worked time, and what the day was with its marks. */
const DayRow = ({
  day,
  attendance,
  missed,
  t,
  language,
}: {
  readonly day: OwnDay;
  readonly attendance: OwnAttendance;
  readonly missed: ReadonlySet<string>;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  const status = dayStatusOf(day, attendance.today, missed);
  // A duration only for a start with its stop (owner, 15 Dec 2026).
  const closed = status.key !== 'missingPunch' && status.key !== 'atWork';

  return (
    <tr>
      <td>
        <time dateTime={day.attendanceDate} className="font-semibold">
          {dayLabel(day.attendanceDate, language)}
        </time>
      </td>
      <td dir="ltr">{clockTime(day.firstInAt, attendance.zone, language)}</td>
      <td dir="ltr">{clockTime(day.lastOutAt, attendance.zone, language)}</td>
      <td dir="ltr">{closed && day.workedMinutes > 0 ? duration(day.workedMinutes) : '—'}</td>
      <td>
        <StatusPill status={status.tone}>{t(`ui.attendance.status.${status.key}`)}</StatusPill>
        <PunctualityMarks day={day} t={t} />
        {day.leaveMinutes > 0 && status.key !== 'leave' ? (
          <span className="ms-2 text-xs text-muted-foreground">
            {t('attendance.onLeave', { time: duration(day.leaveMinutes) })}
          </span>
        ) : null}
      </td>
    </tr>
  );
};

/**
 * Late and left early beside the day's state (owner, 16 Dec 2026), with the minutes past the grace
 * HR set. The server's calculation decides both; this page only shows them.
 */
const PunctualityMarks = ({
  day,
  t,
}: {
  readonly day: OwnDay;
  readonly t: Translate;
}): ReactNode => (
  <>
    {(day.lateMinutes ?? 0) > 0 ? (
      <span className="ms-2">
        <StatusPill status="warning">
          {t('ui.attendance.lateBy', { time: duration(day.lateMinutes ?? 0) })}
        </StatusPill>
      </span>
    ) : null}
    {(day.earlyLeaveMinutes ?? 0) > 0 ? (
      <span className="ms-2">
        <StatusPill status="warning">
          {t('ui.attendance.earlyBy', { time: duration(day.earlyLeaveMinutes ?? 0) })}
        </StatusPill>
      </span>
    ) : null}
  </>
);

const PUNCH_ICON: Readonly<Record<string, IconName>> = {
  clock_in: 'logIn',
  clock_out: 'logOut',
  break_start: 'coffee',
  break_end: 'coffee',
};

/** One punch on today's timeline: its time, what it was, and the line to the next one. */
const PunchStep = ({
  punch,
  last,
  zone,
  t,
  language,
}: {
  readonly punch: OwnPunch;
  readonly last: boolean;
  readonly zone: string;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <li className="flex items-stretch gap-3">
    <span aria-hidden="true" className="flex w-4 flex-col items-center">
      <span
        className={`mt-4 size-3.5 shrink-0 rounded-full ${
          punch.kind === 'clock_in'
            ? 'bg-emerald-500'
            : punch.kind === 'clock_out'
              ? 'bg-primary'
              : 'bg-muted-foreground/40'
        }`}
      />
      {last ? null : <span className="w-px flex-1 bg-border" />}
    </span>
    <span
      className={`flex flex-1 items-center gap-3 rounded-xl px-4 py-3 ${
        punch.kind === 'clock_in' ? 'me-tone-green' : 'bg-muted/60'
      }`}
    >
      <span className="font-semibold" dir="ltr">
        {clockTime(punch.occurredAt, zone, language)}
      </span>
      <Icon name={PUNCH_ICON[punch.kind] ?? 'clock'} size={18} />
      <span className={punch.kind === 'clock_in' ? 'me-tile-value font-semibold' : ''}>
        {translated(t, `attendance.kinds.${punch.kind}`, punch.kind)}
        {punch.purpose === undefined || punch.purpose === 'work'
          ? ''
          : ` · ${translated(t, `attendance.purposes.${punch.purpose}`, punch.purpose)}`}
      </span>
    </span>
  </li>
);

/** Today's punches as a timeline, earliest first, with what each was for. */
export const TodayTimeline = ({
  attendance,
  t,
  language,
}: {
  readonly attendance: OwnAttendance;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  const activity = todayActivity(attendance.recentPunches, attendance.today);

  return (
    <Panel
      icon="clock"
      title={t('ui.attendance.todayActivity')}
      actions={
        <span className="text-sm text-muted-foreground">
          {dayLabel(attendance.today, language)}
        </span>
      }
    >
      {activity.punches.length === 0 ? (
        <Empty icon="clock">{t('home.today.none')}</Empty>
      ) : (
        <ol className="flex flex-col gap-2">
          {activity.punches.map((punch: OwnPunch, index) => (
            <PunchStep
              key={`${punch.occurredAt}-${punch.kind}`}
              punch={punch}
              last={index === activity.punches.length - 1}
              zone={attendance.zone}
              t={t}
              language={language}
            />
          ))}
        </ol>
      )}
    </Panel>
  );
};

/** Days worked out of the working days so far this month, as a bar. */
export const MonthlySummary = ({
  worked,
  working,
  monthName,
  t,
}: {
  readonly worked: number;
  readonly working: number;
  readonly monthName: string;
  readonly t: Translate;
}): ReactNode => {
  const share = working > 0 ? Math.min(100, (worked / working) * 100) : 0;

  return (
    <Panel icon="chart" title={t('ui.attendance.monthlySummary', { month: monthName })}>
      <div className="flex items-center gap-4">
        <div
          className="h-3 flex-1 overflow-hidden rounded-full bg-muted"
          role="img"
          aria-label={t('ui.attendance.workedOf', {
            worked: String(worked),
            working: String(working),
          })}
        >
          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${share}%` }} />
        </div>
        <div className="text-end">
          <p className="text-2xl font-bold" dir="ltr">
            {worked} / {working}
          </p>
          <p className="text-sm text-muted-foreground">{t('ui.attendance.workedDays')}</p>
        </div>
      </div>
    </Panel>
  );
};

/**
 * Attendance requests (owner, 10 Dec 2026): the reader's missed punches still open, and the
 * punches HR fixed for them. Only HR corrects punches (owner, 9 Dec 2026), so this asks the
 * reader to tell HR; it sends nothing itself.
 */
const MissedPanel = ({
  missed,
  t,
  language,
}: {
  readonly missed: readonly OwnMissedPunch[];
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <Panel icon="hourglass" title={t('ui.attendance.missedTitle')}>
    <p className="text-sm text-muted-foreground">{t('ui.attendance.missedHint')}</p>
    {missed.length === 0 ? (
      <Empty icon="check">{t('ui.attendance.noMissed')}</Empty>
    ) : (
      <ul className="flex flex-col gap-2">
        {missed.map((one) => (
          <li
            key={`${one.attendanceDate}-${one.kind}`}
            className="me-tone-amber flex items-center gap-3 rounded-xl px-4 py-3"
          >
            <span className="me-tile-value">
              <Icon name={one.kind === 'missing_clock_in' ? 'logIn' : 'logOut'} />
            </span>
            <span className="flex-1 font-semibold">{t(`ui.attendance.missed.${one.kind}`)}</span>
            <time dateTime={one.attendanceDate} className="text-sm">
              {dayLabel(one.attendanceDate, language)}
            </time>
          </li>
        ))}
      </ul>
    )}
  </Panel>
);

const FixesPanel = ({
  fixes,
  zone,
  t,
  language,
}: {
  readonly fixes: readonly OwnFix[];
  readonly zone: string;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <Panel icon="check" title={t('ui.attendance.fixesTitle')}>
    <p className="text-sm text-muted-foreground">{t('ui.attendance.fixesHint')}</p>
    {fixes.length === 0 ? (
      <Empty icon="info">{t('ui.attendance.noFixes')}</Empty>
    ) : (
      <ul className="flex flex-col gap-2">
        {fixes.map((fix) => (
          <li
            key={`${fix.attendanceDate}-${fix.fixedAt}-${fix.kind}`}
            className="me-tone-green flex flex-wrap items-center gap-3 rounded-xl px-4 py-3"
          >
            <span className="me-tile-value">
              <Icon name="check" />
            </span>
            <span className="flex-1 font-semibold">
              {t(`ui.attendance.fix.${fix.kind}`, {
                punch:
                  fix.punchKind === undefined
                    ? ''
                    : translated(t, `attendance.kinds.${fix.punchKind}`, fix.punchKind),
                time: fix.occurredAt === undefined ? '' : clockTime(fix.occurredAt, zone, language),
              })}
            </span>
            <time dateTime={fix.attendanceDate} className="text-sm">
              {dayLabel(fix.attendanceDate, language)}
            </time>
          </li>
        ))}
      </ul>
    )}
  </Panel>
);

export const MissedAndFixed = ({
  missed,
  fixes,
  zone,
  t,
  language,
}: {
  readonly missed: readonly OwnMissedPunch[];
  readonly fixes: readonly OwnFix[];
  readonly zone: string;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
    <MissedPanel missed={missed} t={t} language={language} />
    <FixesPanel fixes={fixes} zone={zone} t={t} language={language} />
  </div>
);
