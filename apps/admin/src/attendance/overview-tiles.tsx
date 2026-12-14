import type { ReactNode } from 'react';
import type { AttendanceDashboardView } from '@work/attendance/contracts';

import { StatBoard, type StatFigure } from '../shell/stat-board';
import type { UiIconName } from '../shell/ui-icons';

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

/**
 * The day's counts as the site's figures (owner, 14 Dec 2026: "make the cards like balances"): the
 * missed punches on the big card, the four day counts as white rectangles. Each one still opens the
 * people behind it, and the open one closes again.
 */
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
}): ReactNode => {
  if (dashboard === undefined) return null;
  const specs = new Map(tileSpecs(t, dashboard).map((spec) => [spec.key, spec]));
  const href = (key: TileKey): string =>
    overviewHref(language, date, today, open === key ? undefined : key);
  const figure = (key: TileKey, hint?: string): StatFigure => {
    const spec = specs.get(key);
    const shown = hint ?? spec?.hint;
    return {
      key,
      label: spec?.label ?? key,
      value: spec?.value,
      href: href(key),
      open: open === key,
      ...(shown === undefined ? {} : { hint: shown }),
    };
  };
  const missed = figure('missed');
  const notYet = specs.get('notYet')?.value;
  return (
    <StatBoard
      lead={{
        ...missed,
        action: { label: t('admin.attendanceOverview.seeWho'), href: href('missed') },
      }}
      figures={[
        figure(
          'expected',
          notYet === undefined
            ? undefined
            : t('admin.attendanceOverview.notYetHint').replace('{count}', String(notYet)),
        ),
        figure('atWork'),
        figure('late'),
        figure('absent'),
      ]}
    />
  );
};
