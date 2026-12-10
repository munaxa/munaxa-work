import type { ReactNode } from 'react';
import type { AttendanceDashboardView } from '@work/attendance/contracts';

import { UiIcon, type UiIconName } from '../shell/ui-icons';

import { DASH } from './exact';
import type { AttendanceProps } from './frame';
import type { Language } from './locale';
import { percentOf } from './overview';
import type { TileKey } from './overview-data';

/**
 * The day's six counts as tinted tiles (owner mockup, 10 Dec 2026), each one opening the people
 * behind it ("when click on late card will show the late employee list"). The open tile is marked
 * and clicking it again closes its list.
 *
 * Shares are of the people expected, and never shown above 100%: the mockup's "Late 400%" for one
 * person expected was one late day counted four times, fixed in the dashboard's own count.
 */

export interface TileSpec {
  readonly key: string;
  readonly icon: UiIconName;
  readonly tone: 'rose' | 'green' | 'amber' | 'lavender' | 'sky' | 'red';
  readonly label: string;
  readonly value: number | string;
  readonly hint?: string;
}

/** The six tiles' figures, from the dashboard alone. */
export const tileSpecs = (
  t: (key: string) => string,
  dashboard: AttendanceDashboardView,
): readonly TileSpec[] => {
  const { expected, present, late, absencePendingExplanation: absent } = dashboard;
  const share = (part: number): string | undefined => {
    const percent = percentOf(part, expected);
    return percent === undefined ? undefined : `${String(Math.min(100, percent))}%`;
  };
  const shared = (part: number): { readonly hint?: string } => {
    const hint = share(part);
    return hint === undefined ? {} : { hint };
  };
  const label = (key: string): string => t(`admin.attendanceOverview.${key}`);
  const tile = (
    key: TileKey,
    icon: UiIconName,
    tone: TileSpec['tone'],
    value: number | string,
    hint: { readonly hint?: string } = {},
  ): TileSpec => ({ key, icon, tone, value, label: label(key), ...hint });
  return [
    tile('expected', 'users', 'rose', expected),
    tile('atWork', 'monitorCheck', 'green', present, shared(present)),
    tile('late', 'clock', 'amber', late, shared(late)),
    tile('absent', 'calendarX', 'lavender', absent, shared(absent)),
    {
      ...tile('notYet', 'hourglass', 'sky', Math.max(0, expected - present - absent)),
      label: t('admin.home.day.notYet'),
    },
    {
      ...tile('missed', 'fingerprint', 'red', dashboard.missedPunches ?? DASH),
      label: label('missedPunches'),
      hint: label('lastTwoWeeks'),
    },
  ];
};

/** The Overview's address for a day, with one tile's list open or none. */
export const overviewHref = (
  language: Language,
  date: string,
  today: string,
  tile: TileKey | undefined,
): string =>
  `/attendance?view=overview${date === today ? '' : `&date=${date}`}${
    tile === undefined ? '' : `&show=${tile}`
  }&lang=${language}${tile === undefined ? '' : '#tile-list'}`;

export const TileLink = ({
  spec,
  href,
  open,
}: {
  readonly spec: TileSpec;
  readonly href: string;
  readonly open: boolean;
}): ReactNode => (
  <a
    href={href}
    aria-expanded={open}
    aria-controls={open ? 'tile-list' : undefined}
    className={`work-lift work-tile work-tone-${spec.tone} flex h-full items-center gap-4 rounded-2xl px-4 py-4 ${
      open ? 'ring-2 ring-primary ring-offset-2 ring-offset-background' : ''
    }`}
  >
    <span
      aria-hidden="true"
      className="work-tile-icon inline-flex size-12 shrink-0 items-center justify-center rounded-full"
    >
      <UiIcon name={spec.icon} size={24} />
    </span>
    <span className="flex min-w-0 flex-col">
      <span className="work-tile-value font-display text-3xl font-bold tabular-nums">
        {spec.value}
      </span>
      <span className="text-sm font-semibold">{spec.label}</span>
      {spec.hint === undefined ? null : (
        <span className="text-sm text-muted-foreground">
          <bdi>{spec.hint}</bdi>
        </span>
      )}
    </span>
  </a>
);

export const OverviewTiles = ({
  t,
  language,
  dashboard,
  date,
  today,
  open,
}: AttendanceProps & {
  readonly language: Language;
  readonly dashboard: AttendanceDashboardView | undefined;
  readonly date: string;
  readonly today: string;
  readonly open: TileKey | undefined;
}): ReactNode =>
  dashboard === undefined ? null : (
    <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
      {tileSpecs(t, dashboard).map((spec) => (
        <li key={spec.key}>
          <TileLink
            spec={spec}
            open={open === spec.key}
            href={overviewHref(
              language,
              date,
              today,
              open === spec.key ? undefined : (spec.key as TileKey),
            )}
          />
        </li>
      ))}
    </ul>
  );
