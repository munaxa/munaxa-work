import type { ReactNode } from 'react';
import { Stack } from '@munaxa/ui';

import type { JobPerson } from '../shell/choices';
import type { AttendanceRegister } from './api';
import { loadDashboards } from './api';
import type { Language, Translate } from './locale';
import { DayRing, weekEnding, WeekChart, type DayOfWeek } from './overview';
import {
  loadFixPage,
  loadTileList,
  tileOf,
  type FixPage,
  type ListedPerson,
  type TileKey,
} from './overview-data';
import { FixThese } from './overview-fix';
import { TileList } from './overview-people';
import { OverviewTiles } from './overview-tiles';

/**
 * Attendance's Overview view (owner mockup, 10 Dec 2026): the tiles, the people behind an open
 * tile, the last seven days, the day, and "Fix these" with page numbers.
 */

/** What the Overview reads besides the counts: a page of "Fix these" and an open tile's people. */
export interface OverviewExtras {
  readonly week: readonly DayOfWeek[];
  readonly fix: FixPage | undefined;
  readonly tile: TileKey | undefined;
  readonly people: readonly ListedPerson[] | undefined;
  readonly fixPage: number;
  readonly listPage: number;
}

const pageNumber = (value: string | undefined): number => {
  const parsed = Number.parseInt(value ?? '1', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
};

export const loadOverviewExtras = async (
  date: string,
  today: string,
  parameter: (name: string) => string | undefined,
): Promise<OverviewExtras> => {
  const tile = tileOf(parameter('show'));
  const fixPage = pageNumber(parameter('fixPage'));
  const [week, fix, people] = await Promise.all([
    loadDashboards(weekEnding(date)),
    loadFixPage(fixPage),
    tile === undefined ? Promise.resolve(undefined) : loadTileList(tile, date, today),
  ]);
  return { week, fix, tile, people, fixPage, listPage: pageNumber(parameter('listPage')) };
};

/** The Overview (owner mockup 10 Dec 2026): tiles that open their people, the week, the day, "Fix these". */
export const OverviewView = ({
  t,
  language,
  register,
  jobs,
  extras,
  date,
  today,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly register: AttendanceRegister;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly extras: OverviewExtras;
  readonly date: string;
  readonly today: string;
}): ReactNode => {
  const day = date === today ? '' : `&date=${date}`;
  const open = extras.tile === undefined ? '' : `&show=${extras.tile}`;
  return (
    <Stack gap={6}>
      <OverviewTiles
        {...{ t, language, date, today }}
        dashboard={register.dashboard}
        open={extras.tile}
      />
      {extras.tile === undefined ? null : (
        <TileList
          {...{ t, language, jobs, date, today }}
          tile={extras.tile}
          people={extras.people}
          page={extras.listPage}
        />
      )}
      <div className="grid items-stretch gap-6 lg:grid-cols-2">
        <WeekChart t={t} language={language} week={extras.week} />
        <DayRing t={t} dashboard={register.dashboard} />
      </div>
      <FixThese
        {...{ t, language, jobs }}
        fix={extras.fix}
        pageHref={(page) =>
          `/attendance?view=overview${day}${open}${page > 1 ? `&fixPage=${String(page)}` : ''}&lang=${language}#fix-these`
        }
      />
    </Stack>
  );
};
