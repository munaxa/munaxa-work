import type { ReactNode } from 'react';

import { clockTime, duration } from '../attendance/time';
import { todayActivity, type TodayActivity } from '../attendance/today';
import type { OwnAttendance } from '../attendance/views';
import { Icon } from '../shell/icons';
import type { Language, Translate } from '../shell/locale';
import { Empty, Panel, StatusPill, type Status } from '../shell/page-parts';
import { tabHref } from '../shell/portal-tabs';
import { todayLine } from './figures';

/** Check-in, break and check-out, each with its time, or dashes while it has not happened. */
const TodaySteps = ({
  activity,
  zone,
  t,
  language,
}: {
  readonly activity: TodayActivity;
  readonly zone: string;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  const steps: readonly (readonly [string, string | undefined, string])[] = [
    [t('ui.home.checkIn'), activity.firstIn?.occurredAt, 'bg-emerald-500'],
    [t('ui.home.break'), activity.breakStart?.occurredAt, 'bg-primary'],
    [t('ui.home.checkOut'), activity.lastOut?.occurredAt, 'bg-primary'],
  ];

  return (
    <ol className="grid grid-cols-3 gap-2 text-center text-sm">
      {steps.map(([label, iso, colour]) => (
        <li key={label} className="flex flex-col items-center gap-1">
          <span
            aria-hidden="true"
            className={`size-3 rounded-full ${iso === undefined ? 'bg-muted-foreground/30' : colour}`}
          />
          <span className="font-semibold" dir="ltr">
            {iso === undefined ? '--:--' : clockTime(iso, zone, language)}
          </span>
          <span className="text-muted-foreground">{label}</span>
        </li>
      ))}
    </ol>
  );
};

const STATUS: Readonly<Record<string, Status>> = { in: 'success', break: 'warning' };

/** Today's punches in order, and how long the reader has worked so far. */
export const AttendanceToday = ({
  attendance,
  nowMs,
  t,
  language,
}: {
  readonly attendance: OwnAttendance | undefined;
  readonly nowMs: number;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  const more = { href: tabHref('attendance', language), label: t('ui.home.myAttendance') };

  if (attendance === undefined || !attendance.linked) {
    return (
      <Panel icon="clock" title={t('ui.home.attendanceToday')} more={more}>
        <Empty>{t('home.today.unknown')}</Empty>
      </Panel>
    );
  }
  const activity = todayActivity(attendance.recentPunches, attendance.today, nowMs);

  return (
    <Panel icon="clock" title={t('ui.home.attendanceToday')} more={more}>
      <div>
        <StatusPill status={STATUS[activity.state] ?? 'muted'}>
          {todayLine(activity, attendance.zone, t, language)}
        </StatusPill>
      </div>
      <TodaySteps activity={activity} zone={attendance.zone} t={t} language={language} />
      <div className="me-tone-green flex items-center gap-3 rounded-xl px-4 py-3">
        <span className="me-tile-icon inline-flex size-10 items-center justify-center rounded-full">
          <Icon name="chart" />
        </span>
        <div>
          <p className="text-sm">{t('ui.home.workingDuration')}</p>
          <p className="me-tile-value text-xl font-bold" dir="ltr">
            {duration(activity.workedMinutes)}
          </p>
        </div>
      </div>
    </Panel>
  );
};
