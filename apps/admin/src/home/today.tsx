import type { CSSProperties, ReactNode } from 'react';
import { Card, CountUp } from '@munaxa/ui';
import type { AttendanceDashboardView } from '@work/attendance/contracts';

import { navIcon } from '../shell/nav-icons';
import type { Translate } from '../shell/locale';
import { UiIcon, type UiIconName } from '../shell/ui-icons';
import { fill } from './sections';

/**
 * The home's "today at work" card (2 Dec 2026 restyle): a ring of the people in against the people
 * expected, a bar of how the day splits, and the counts that need somebody. Every figure is the
 * Attendance dashboard's own.
 */

/**
 * A ring that draws itself from empty to `share` of its circumference. The final state is in the
 * markup (`stroke-dashoffset`), so without the animation (reduced motion, no CSS) it is simply
 * there.
 */
export const Ring = ({
  share,
  label,
  children,
  size = 132,
}: {
  readonly share: number;
  readonly label: string;
  readonly children: ReactNode;
  readonly size?: number;
}): ReactNode => {
  const thickness = 12;
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(1, Math.max(0, share));
  const offset = circumference * (1 - clamped);
  return (
    <div
      className="relative flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
      role="img"
      aria-label={label}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={thickness}
          className="stroke-muted"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={thickness}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="work-ring stroke-primary"
          style={{ '--work-ring-from': String(circumference) } as CSSProperties}
        />
      </svg>
      <div
        className="absolute inset-0 flex flex-col items-center justify-center"
        aria-hidden="true"
      >
        {children}
      </div>
    </div>
  );
};

interface Segment {
  readonly key: string;
  readonly value: number;
  readonly className: string;
}

/** One bar split by how the day is going, each part growing in from the start edge. */
const DayBar = ({
  t,
  segments,
  total,
}: {
  readonly t: Translate;
  readonly segments: readonly Segment[];
  readonly total: number;
}): ReactNode => (
  <div className="flex flex-col gap-3">
    <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
      {segments.map((segment) =>
        segment.value <= 0 ? null : (
          <span
            key={segment.key}
            className={`work-grow h-full ${segment.className}`}
            style={{ width: `${String((segment.value / total) * 100)}%` }}
          />
        ),
      )}
    </div>
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
      {segments.map((segment) => (
        <li key={segment.key} className="flex items-center gap-1.5">
          <span aria-hidden="true" className={`size-2.5 rounded-full ${segment.className}`} />
          <span>{t(`admin.home.day.${segment.key}`)}</span>
          <span className="font-semibold tabular-nums text-foreground">{segment.value}</span>
        </li>
      ))}
    </ul>
  </div>
);

const EDGE = {
  rose: 'border-s-[#b4475f]',
  amber: 'border-s-warning',
  red: 'border-s-destructive',
  muted: 'border-s-muted-foreground/40',
} as const;

/**
 * One of the four counts under the ring (owner, 14 Dec 2026: wider cards, every one clickable): a
 * white card with a coloured start edge, the number, what it counts, and an arrow to the people.
 */
const MiniFigure = ({
  label,
  value,
  tone,
  href,
}: {
  readonly label: string;
  readonly value: number;
  readonly tone: keyof typeof EDGE;
  readonly href: string;
}): ReactNode => (
  <a
    href={href}
    className={`work-lift group flex min-w-0 items-center gap-2.5 rounded-xl border border-border border-s-4 bg-card px-3 py-3 ${EDGE[tone]}`}
  >
    <span className="font-display text-2xl font-bold tabular-nums text-[var(--work-ink,var(--foreground))]">
      <CountUp value={value} durationMs={900} />
    </span>
    <span className="min-w-0 flex-1 text-sm font-semibold leading-snug hyphens-auto text-foreground">
      {label}
    </span>
    <span
      aria-hidden="true"
      className="text-muted-foreground transition-transform group-hover:translate-x-0.5 rtl:-scale-x-100 [&_svg]:size-3.5"
    >
      {navIcon('arrow')}
    </span>
  </a>
);

/** A card's heading with an optional "open" link at the end. */
export const CardHeading = ({
  title,
  icon,
  action,
}: {
  readonly title: string;
  readonly icon?: UiIconName;
  readonly action?: { readonly href: string; readonly label: string };
}): ReactNode => (
  <div className="flex items-center justify-between gap-2">
    <h2 className="flex items-center gap-3 font-display text-lg font-bold">
      {icon === undefined ? null : (
        <span aria-hidden="true" className="text-primary">
          <UiIcon name={icon} size={26} />
        </span>
      )}
      {title}
    </h2>
    {action === undefined ? null : (
      <a
        href={action.href}
        className="group inline-flex items-center gap-1 text-sm font-medium text-primary"
      >
        {action.label}
        <span className="transition-transform group-hover:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5 [&_svg]:size-3.5">
          {navIcon('arrow')}
        </span>
      </a>
    )}
  </div>
);

const overview = (language: string, show: string): string =>
  `/attendance?view=overview&show=${show}&lang=${language}#tile-list`;

/** The four counts that need somebody, each opening the people behind it. */
const Figures = ({
  t,
  language,
  attendance,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly attendance: AttendanceDashboardView;
}): ReactNode => (
  <div className="grid grid-cols-[repeat(auto-fit,minmax(10.5rem,1fr))] gap-3">
    <MiniFigure
      label={t('admin.home.figure.missedPunches')}
      value={attendance.missedPunches ?? 0}
      tone="rose"
      href={overview(language, 'missed')}
    />
    <MiniFigure
      label={t('admin.home.figure.late')}
      value={attendance.late}
      tone="amber"
      href={overview(language, 'late')}
    />
    <MiniFigure
      label={t('admin.home.figure.exceptions')}
      value={attendance.openExceptions}
      tone="red"
      href={`/attendance?view=exceptions&lang=${language}`}
    />
    <MiniFigure
      label={t('admin.home.figure.absent')}
      value={attendance.absencePendingExplanation}
      tone="muted"
      href={overview(language, 'absent')}
    />
  </div>
);

/** Beside the ring: the share in, and the bar of how the day splits. */
const DayDetail = ({
  t,
  attendance,
  percent,
  segments,
}: {
  readonly t: Translate;
  readonly attendance: AttendanceDashboardView;
  readonly percent: number;
  readonly segments: readonly Segment[];
}): ReactNode => (
  <div className="flex w-full min-w-0 flex-1 flex-col gap-4">
    <div className="flex items-baseline gap-2">
      <span className="font-display text-xl font-semibold tabular-nums">
        <CountUp value={percent} suffix="%" durationMs={1000} />
      </span>
      <span className="text-sm text-muted-foreground">{t('admin.home.inToday')}</span>
    </div>
    {attendance.expected > 0 ? (
      <DayBar t={t} segments={segments} total={attendance.expected} />
    ) : null}
  </div>
);

/**
 * Today at work: how many of the people expected are in, as a ring, and how the day splits, as a
 * bar. Every figure is the Attendance dashboard's own; the only arithmetic here is the remainder the
 * bar needs ("not in yet"), which is the expected count less what the dashboard already placed.
 */
export const TodayCard = ({
  t,
  language,
  attendance,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly attendance: AttendanceDashboardView | undefined;
}): ReactNode => {
  if (attendance === undefined) return null;
  const { expected, present, late, absencePendingExplanation } = attendance;
  const onTime = Math.max(0, present - late);
  const notYet = Math.max(0, expected - present - absencePendingExplanation);
  const share = expected > 0 ? present / expected : 0;
  const percent = Math.round(share * 100);
  const segments: readonly Segment[] = [
    { key: 'onTime', value: onTime, className: 'bg-primary' },
    { key: 'late', value: late, className: 'bg-warning' },
    { key: 'absent', value: absencePendingExplanation, className: 'bg-destructive' },
    { key: 'notYet', value: notYet, className: 'bg-muted-foreground/30' },
  ];
  return (
    <Card className="work-panel flex flex-col gap-4 rounded-2xl p-5">
      <CardHeading
        title={t('admin.home.todayAtWork')}
        icon="clock"
        action={{ href: `/attendance?lang=${language}`, label: t('admin.home.openAttendance') }}
      />
      <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
        <Ring
          size={112}
          share={share}
          label={fill(t('admin.home.summary.present'), { present, expected })}
        >
          <span className="font-display text-3xl font-semibold tabular-nums">
            <CountUp value={present} durationMs={1000} />
          </span>
          <span className="text-xs text-muted-foreground">
            {fill(t('admin.home.ofExpected'), { expected })}
          </span>
        </Ring>
        <DayDetail t={t} attendance={attendance} percent={percent} segments={segments} />
      </div>
      <Figures t={t} language={language} attendance={attendance} />
    </Card>
  );
};
