import { Badge, Card, EmptyState, TBody, TD, TH, THead, TR, Table } from '@munaxa/ui';
import type { ReactNode } from 'react';

import type { Language, Translate } from '../shell/locale';
import { clockTime, dayLabel, duration } from './time';
import type { OwnAttendance, OwnDay, OwnPunch } from './views';

type Tone = 'default' | 'success' | 'warning' | 'danger' | 'muted';

/** What the day was for the reader, in words and colour, from its kind and its minutes. */
export const dayStatus = (day: OwnDay): { readonly key: string; readonly tone: Tone } => {
  if (day.dayKind === 'rest') return { key: 'dayOff', tone: 'muted' };
  if (day.dayKind === 'holiday') return { key: 'holiday', tone: 'muted' };
  if (day.leaveMinutes > 0 && day.workedMinutes === 0) return { key: 'leave', tone: 'default' };
  if (day.absenceMinutes > 0 && day.workedMinutes === 0) return { key: 'absent', tone: 'danger' };
  if (day.absenceMinutes > 0) return { key: 'short', tone: 'warning' };
  if (day.workedMinutes > 0) return { key: 'worked', tone: 'success' };
  return { key: 'noRecord', tone: 'muted' };
};

/** The reader's own days in a month: first clock-in, last clock-out, hours worked, leave. */
export const MyDays = ({
  attendance,
  t,
  language,
}: {
  readonly attendance: OwnAttendance;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  if (attendance.days.length === 0) {
    return (
      <Card className="p-4">
        <EmptyState title={t('attendance.noDays')} />
      </Card>
    );
  }
  const days = [...attendance.days].reverse();

  return (
    <Card className="overflow-x-auto p-0">
      <Table>
        <THead>
          <TR>
            <TH>{t('attendance.date')}</TH>
            <TH>{t('attendance.in')}</TH>
            <TH>{t('attendance.out')}</TH>
            <TH>{t('attendance.worked')}</TH>
            <TH>{t('attendance.state')}</TH>
          </TR>
        </THead>
        <TBody>
          {days.map((day) => (
            <TR key={day.attendanceDate}>
              <TD>
                <time dateTime={day.attendanceDate} className="font-semibold">
                  {dayLabel(day.attendanceDate, language)}
                </time>
              </TD>
              <TD dir="ltr">{clockTime(day.firstInAt, attendance.zone, language)}</TD>
              <TD dir="ltr">{clockTime(day.lastOutAt, attendance.zone, language)}</TD>
              <TD dir="ltr">{day.workedMinutes > 0 ? duration(day.workedMinutes) : '—'}</TD>
              <TD>
                <Badge tone={dayStatus(day).tone}>
                  {t(`attendance.status.${dayStatus(day).key}`)}
                </Badge>
                {day.leaveMinutes > 0 ? (
                  <span className="ms-2 text-xs text-muted-foreground">
                    {t('attendance.onLeave', { time: duration(day.leaveMinutes) })}
                  </span>
                ) : null}
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </Card>
  );
};

/** A state the catalogue has no words for is shown as the system wrote it, never as a key. */
const translated = (t: Translate, key: string, fallback: string): string => {
  const text = t(key);
  return text === key ? fallback.replace(/_/g, ' ') : text;
};

/** Yesterday's and today's clock-ins and outs, newest first, with what each was for. */
export const RecentPunches = ({
  punches,
  zone,
  t,
  language,
}: {
  readonly punches: readonly OwnPunch[];
  readonly zone: string;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  if (punches.length === 0) {
    return <p className="text-sm text-muted-foreground">{t('attendance.noPunches')}</p>;
  }
  return (
    <ol className="flex flex-col gap-2">
      {[...punches].reverse().map((punch) => (
        <li
          key={`${punch.occurredAt}-${punch.kind}`}
          className="flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-2.5"
        >
          <span
            aria-hidden="true"
            className={`size-2.5 rounded-full ${
              punch.kind === 'clock_in' || punch.kind === 'break_end'
                ? 'bg-emerald-500'
                : punch.kind === 'break_start'
                  ? 'bg-amber-500'
                  : 'bg-primary'
            }`}
          />
          <span className="font-semibold" dir="ltr">
            {clockTime(punch.occurredAt, zone, language)}
          </span>
          <span className="text-sm">
            {translated(t, `attendance.kinds.${punch.kind}`, punch.kind)}
            {punch.purpose === undefined || punch.purpose === 'work'
              ? ''
              : ` · ${translated(t, `attendance.purposes.${punch.purpose}`, punch.purpose)}`}
          </span>
          <span className="ms-auto text-xs text-muted-foreground">
            {dayLabel(punch.attendanceDate, language)}
          </span>
        </li>
      ))}
    </ol>
  );
};
