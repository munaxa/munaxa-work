import type { ReactNode } from 'react';
import type { ScheduleView, ShiftView } from '@work/attendance/contracts';

import { UiIcon } from '../shell/ui-icons';

import { RotaChange } from './definition-change';

import type { AttendanceProps } from './frame';
import { nameIn, type Language } from './locale';
import { STATUS_TONE } from './setup-data';
import { Pill } from './view-frame';

/** The rotas beside the shifts on Shifts and rota (owner mockup, 10 Dec 2026). */

interface RotaChangeContext {
  readonly back: string;
  readonly today: string;
  readonly shifts: readonly ShiftView[];
}

const RotaItem = ({
  t,
  language,
  schedule,
  change,
}: AttendanceProps & {
  readonly language: Language;
  readonly schedule: ScheduleView;
  readonly change: RotaChangeContext | undefined;
}): ReactNode => (
  <li className="flex items-center gap-3 rounded-xl border border-border px-3 py-3">
    <span
      aria-hidden="true"
      className="work-tone-lavender grid size-10 shrink-0 place-items-center rounded-xl text-[var(--work-ink)]"
    >
      <UiIcon name="calendarClock" size={20} />
    </span>
    <span className="flex min-w-0 flex-1 flex-col">
      <span className="truncate font-semibold">{nameIn(schedule.name, language)}</span>
      <span className="text-xs text-muted-foreground">
        {t('admin.attendanceSetup.cycleDays').replace('{days}', String(schedule.cycleLengthDays))}
      </span>
    </span>
    <Pill tone={STATUS_TONE[schedule.status] ?? 'muted'}>
      {t(`attendance.definition.${schedule.status}`)}
    </Pill>
    {change !== undefined && schedule.status === 'published' ? (
      <RotaChange t={t} language={language} schedule={schedule} {...change} />
    ) : null}
  </li>
);

/** The rotas beside the shifts: name, cycle and state, and New rota. */
export const RotasPanel = ({
  t,
  language,
  schedules: all,
  canAdd,
  change,
}: AttendanceProps & {
  readonly language: Language;
  readonly schedules: readonly ScheduleView[] | undefined;
  readonly canAdd: boolean;
  readonly change?: RotaChangeContext | undefined;
}): ReactNode => {
  // A changed rota's old version stays readable but is not listed (owner test 20 Dec 2026).
  const schedules = all?.filter((schedule) => schedule.status !== 'superseded');
  return (
    <aside
      id="rotas"
      className="work-panel flex flex-col gap-4 rounded-2xl border border-border bg-card p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-lg font-semibold">
          {t('admin.attendanceSetup.rotas')}{' '}
          <span className="text-muted-foreground">({schedules?.length ?? 0})</span>
        </h2>
        {canAdd ? (
          <a
            href={`/attendance/rota/new?lang=${language}`}
            className="text-sm font-semibold text-primary hover:underline"
          >
            {t('admin.attendanceSetup.newRota')}
          </a>
        ) : null}
      </div>
      {schedules === undefined || schedules.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t(
            schedules === undefined
              ? 'admin.attendanceSetup.unavailable'
              : 'attendance.label.noSchedules',
          )}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {schedules.map((schedule) => (
            <RotaItem
              key={schedule.scheduleId}
              t={t}
              language={language}
              schedule={schedule}
              change={change}
            />
          ))}
        </ul>
      )}
    </aside>
  );
};
