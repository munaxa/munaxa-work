import type { ReactNode } from 'react';

import type { JobPerson } from '../shell/choices';
import { PageNumbers, positionOf } from '../shell/page-numbers';
import { UiIcon } from '../shell/ui-icons';

import { instant, minutes } from './exact';
import { Isolated, Verdict, type AttendanceProps } from './frame';
import type { Language } from './locale';
import { longDay } from './overview';
import { LIST_PAGE_SIZE, type ListedPerson, type TileKey } from './overview-data';
import { overviewHref } from './overview-tiles';
import { dayHref } from './register';

/**
 * The people behind a tile (owner, 10 Dec 2026: "when click on late card will show the late
 * employee list"), ten a page, each opening their day. Shown under the tiles, with a way to close
 * it, so the reader never leaves the Overview.
 */

/** Up to two initials of a name. */
const initialsOf = (name: string): string =>
  name
    .split(/\s+/u)
    .slice(0, 2)
    .map((word) => word.slice(0, 1))
    .join('');

/** The person's name, or their number when the reader may not see the name. */
const NameLines = ({
  job,
  employmentId,
}: {
  readonly job: JobPerson | undefined;
  readonly employmentId: string;
}): ReactNode =>
  job?.name === undefined ? (
    <bdi className="truncate font-semibold">{job?.number ?? employmentId}</bdi>
  ) : (
    <>
      <span className="truncate font-semibold">{job.name}</span>
      <bdi className="truncate text-xs text-muted-foreground">{job.number}</bdi>
    </>
  );

/** The person: initials, the name and the employee number under it. */
export const PersonCell = ({
  job,
  employmentId,
}: {
  readonly job: JobPerson | undefined;
  readonly employmentId: string;
}): ReactNode => {
  const initials = initialsOf(job?.name ?? job?.number ?? '?');
  return (
    <span className="flex items-center gap-3">
      <span
        aria-hidden="true"
        className="work-tone-rose grid size-10 shrink-0 place-items-center rounded-full font-display text-sm font-semibold text-[var(--work-ink)]"
      >
        {initials}
      </span>
      <span className="flex min-w-0 flex-col">
        <NameLines job={job} employmentId={employmentId} />
      </span>
    </span>
  );
};

/** "Open day →", the way into one person's day. */
export const OpenDay = ({ t, href }: AttendanceProps & { readonly href: string }): ReactNode => (
  <a
    href={href}
    className="inline-flex items-center gap-1 font-semibold whitespace-nowrap text-primary hover:underline"
  >
    {t('admin.attendanceOverview.open')}
    <UiIcon name="arrowRight" size={16} className="rtl:-scale-x-100" />
  </a>
);

/** What the line beside a name says: the time, how late, or what was missed and when. */
const Detail = ({
  t,
  language,
  person,
}: AttendanceProps & { readonly language: Language; readonly person: ListedPerson }): ReactNode => {
  if (person.kind !== undefined) {
    return (
      <span className="flex flex-col">
        <Verdict t={t} kind={person.kind} />
        <span className="text-xs text-muted-foreground">
          {person.minutes === undefined || person.minutes === 0 ? (
            <Isolated>{longDay(person.attendanceDate, language)}</Isolated>
          ) : (
            minutes(t, person.minutes)
          )}
        </span>
      </span>
    );
  }
  return (
    <span className="text-sm text-muted-foreground">
      <Isolated>
        {person.at === undefined ? '—' : instant(person.at, language, person.zone)}
      </Isolated>
    </span>
  );
};

const ListHeading = ({
  t,
  title,
  closeHref,
}: AttendanceProps & { readonly title: string; readonly closeHref: string }): ReactNode => (
  <div className="flex items-center gap-3 px-5 pt-5 pb-3">
    <h2 className="font-display flex-1 text-lg font-bold">{title}</h2>
    <a
      href={closeHref}
      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-semibold text-muted-foreground hover:bg-muted"
    >
      <UiIcon name="close" size={16} />
      {t('admin.attendanceOverview.closeList')}
    </a>
  </div>
);

const ListBody = ({
  t,
  language,
  jobs,
  people,
  shown,
}: AttendanceProps & {
  readonly language: Language;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly people: readonly ListedPerson[] | undefined;
  readonly shown: readonly ListedPerson[];
}): ReactNode =>
  people === undefined ? (
    <p className="px-5 pb-5 text-sm text-muted-foreground">
      {t('admin.attendanceOverview.listUnavailable')}
    </p>
  ) : shown.length === 0 ? (
    <p className="px-5 pb-5 text-sm text-muted-foreground">
      {t('admin.attendanceOverview.listEmpty')}
    </p>
  ) : (
    <ul className="flex flex-col">
      {shown.map((person) => (
        <li
          key={person.key}
          className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-4 border-t border-border px-5 py-3"
        >
          <PersonCell job={jobs.get(person.employmentId)} employmentId={person.employmentId} />
          <Detail t={t} language={language} person={person} />
          <OpenDay t={t} href={dayHref(person.employmentId, person.attendanceDate, language)} />
        </li>
      ))}
    </ul>
  );

export const TileList = ({
  t,
  language,
  jobs,
  tile,
  people,
  date,
  today,
  page,
}: AttendanceProps & {
  readonly language: Language;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly tile: TileKey;
  readonly people: readonly ListedPerson[] | undefined;
  readonly date: string;
  readonly today: string;
  readonly page: number;
}): ReactNode => {
  const all = people ?? [];
  const position = positionOf(page, LIST_PAGE_SIZE, all.length);
  const shown = all.slice(Math.max(0, position.from - 1), position.to);
  const base = overviewHref(language, date, today, tile).replace('#tile-list', '');
  const title = t(`admin.attendanceOverview.list.${tile}`).replace(
    '{day}',
    longDay(date, language),
  );
  return (
    <section
      id="tile-list"
      aria-label={title}
      className="work-panel overflow-hidden rounded-2xl border border-border bg-card"
    >
      <ListHeading t={t} title={title} closeHref={overviewHref(language, date, today, undefined)} />
      <ListBody {...{ t, language, jobs }} people={people} shown={shown} />
      {all.length === 0 ? null : (
        <PageNumbers
          t={t}
          language={language}
          position={position}
          href={(to) => `${base}${to > 1 ? `&listPage=${String(to)}` : ''}#tile-list`}
        />
      )}
    </section>
  );
};
