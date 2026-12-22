import type { ReactNode } from 'react';
import type { AttendanceDayView, TimeEventView } from '@work/attendance/contracts';

import { FolderTabs } from '../shell/folder-tabs';
import { StatBoard } from '../shell/stat-board';
import { Cell, Isolated, Row, Rows, Term, When } from './frame';
import { replacedIn } from './punches';
import { AddPunchPanel, PunchMenu, type PanelDay } from './punch-panels';
import { wallTimeOf } from './punch-time';
import type { Language } from './locale';

/**
 * The attendance day page in the owner's pick (22 Dec 2026, "Tabs plus side panel"): the day in
 * four cards, then folder tabs (Punches, Fixes, All figures, History). Fixes open in a side panel.
 * Every figure is the server's; the page counts nothing except the gap between two punches it
 * shows as time away.
 */

export const DAY_TABS = ['punches', 'fixes', 'figures', 'history'] as const;
export type DayTab = (typeof DAY_TABS)[number];

export const dayTabOf = (value: string | undefined): DayTab =>
  DAY_TABS.find((tab) => tab === value) ?? 'punches';

type Translate = (key: string) => string;

/** "8 h 38 min", or "38 min" under an hour. */
export const hoursAndMinutes = (t: Translate, value: number): string => {
  const whole = Math.max(0, Math.round(value));
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;
  return hours === 0
    ? t('admin.dayPage.min').replace('{m}', String(rest))
    : t('admin.dayPage.hm').replace('{h}', String(hours)).replace('{m}', String(rest));
};

const timeOf = (value: Date | string | undefined, zone: string): string | undefined =>
  value === undefined ? undefined : wallTimeOf(value, zone);

/** The four cards: worked (the big one), came in, went home, extra time. */
export const DaySummary = ({
  t,
  attendanceDay,
}: {
  readonly t: Translate;
  readonly attendanceDay: AttendanceDayView;
}): ReactNode => {
  const zone = attendanceDay.zone;
  const from = timeOf(attendanceDay.firstInAt, zone);
  const to = timeOf(attendanceDay.lastOutAt, zone);
  return (
    <StatBoard
      lead={{
        key: 'worked',
        label: t('admin.dayPage.worked'),
        value: hoursAndMinutes(t, attendanceDay.workedMinutes),
        ...(from === undefined || to === undefined
          ? {}
          : { hint: t('admin.dayPage.span').replace('{from}', from).replace('{to}', to) }),
      }}
      figures={[
        {
          key: 'cameIn',
          label: t('admin.dayPage.cameIn'),
          hint: t('admin.dayPage.cameInHint'),
          value: from,
        },
        {
          key: 'wentHome',
          label: t('admin.dayPage.wentHome'),
          hint: t('admin.dayPage.wentHomeHint'),
          value: to,
        },
        {
          key: 'extra',
          label: t('admin.dayPage.extra'),
          hint: t('admin.dayPage.extraHint'),
          value: hoursAndMinutes(t, attendanceDay.overtimeCandidateMinutes),
        },
        {
          key: 'leave',
          label: t('admin.dayPage.leave'),
          hint: t('admin.dayPage.leaveHint'),
          value: hoursAndMinutes(t, attendanceDay.leaveMinutes),
        },
      ]}
    />
  );
};

/** The punches that still count, in time order: none that a fix replaced. */
const currentPunches = (events: readonly TimeEventView[]): readonly TimeEventView[] => {
  const replaced = replacedIn(events);
  return events
    .filter((event) => !replaced.has(event.eventId))
    .sort((left, right) => String(left.occurredAt).localeCompare(String(right.occurredAt)));
};

/** Minutes between a clock-out and the clock-in after it: shown, never counted here. */
const awayAfter = (punches: readonly TimeEventView[], index: number): number | undefined => {
  const here = punches[index];
  const next = punches[index + 1];
  if (here?.kind !== 'clock_out' || next?.kind !== 'clock_in') return undefined;
  return Math.round(
    (new Date(next.occurredAt).getTime() - new Date(here.occurredAt).getTime()) / 60_000,
  );
};

const HowAndWhere = ({
  t,
  event,
}: {
  readonly t: Translate;
  readonly event: TimeEventView;
}): ReactNode => (
  <span className="flex flex-wrap items-center gap-1">
    <Term t={t} group="source" value={event.source} tone="muted" />
    {event.siteName === undefined ? null : (
      <span className="text-sm text-muted-foreground">
        · <bdi>{event.siteName}</bdi>
      </span>
    )}
  </span>
);

const PunchRow = ({
  t,
  event,
  zone,
  away,
  noLeave,
  day,
  canFix,
}: {
  readonly t: Translate;
  readonly event: TimeEventView;
  readonly zone: string;
  readonly away: number | undefined;
  readonly noLeave: boolean;
  readonly day: PanelDay;
  readonly canFix: boolean;
}): ReactNode => (
  <Row>
    <When>
      <Isolated>
        <span className="font-semibold tabular-nums">{wallTimeOf(event.occurredAt, zone)}</span>
      </Isolated>
    </When>
    <Cell>{t(`attendance.event.${event.kind}`)}</Cell>
    <Cell>
      <HowAndWhere t={t} event={event} />
    </Cell>
    <Cell>
      {away === undefined ? null : (
        <span className="font-semibold text-primary">
          {t(noLeave ? 'admin.dayPage.awayNoLeave' : 'admin.dayPage.away').replace(
            '{duration}',
            hoursAndMinutes(t, away),
          )}
        </span>
      )}
    </Cell>
    {canFix ? (
      <Cell>
        <span className="flex justify-end">
          <PunchMenu day={day} event={event} />
        </span>
      </Cell>
    ) : null}
  </Row>
);

/** The Punches tab: the punches that count, each with its ••• menu for HR. */
export const PunchesTab = ({
  t,
  attendanceDay,
  events,
  day,
  canFix,
}: {
  readonly t: Translate;
  readonly attendanceDay: AttendanceDayView;
  readonly events: readonly TimeEventView[];
  readonly day: PanelDay;
  readonly canFix: boolean;
}): ReactNode => {
  const punches = currentPunches(events);
  const noLeave = attendanceDay.leaveMinutes === 0;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {punches.length === 0
            ? t('admin.dayPage.noPunches')
            : t('admin.dayPage.lead').replace('{count}', String(punches.length))}
        </p>
        {canFix ? <AddPunchPanel day={day} /> : null}
      </div>
      {punches.length === 0 ? null : (
        <Rows
          headings={[
            t('admin.dayPage.time'),
            t('admin.dayPage.punch'),
            t('admin.dayPage.how'),
            t('admin.dayPage.note'),
            ...(canFix ? [''] : []),
          ]}
        >
          {punches.map((event, index) => (
            <PunchRow
              key={event.eventId}
              {...{ t, event, day, canFix }}
              zone={attendanceDay.zone}
              away={awayAfter(punches, index)}
              noLeave={noLeave}
            />
          ))}
        </Rows>
      )}
    </div>
  );
};

/** The folder tabs, each an address (`?tab=`), around the picked tab's content. */
export const DayFolder = ({
  t,
  language,
  base,
  current,
  children,
}: {
  readonly t: Translate;
  readonly language: Language;
  /** The day's own address, without query. */
  readonly base: string;
  readonly current: DayTab;
  readonly children: ReactNode;
}): ReactNode => (
  <FolderTabs
    label={t('admin.dayPage.tabs.label')}
    current={current}
    tabs={DAY_TABS.map((key) => ({
      key,
      label: t(`admin.dayPage.tabs.${key}`),
      href: `${base}?${key === 'punches' ? '' : `tab=${key}&`}lang=${language}`,
    }))}
  >
    {children}
  </FolderTabs>
);
