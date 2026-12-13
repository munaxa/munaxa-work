import type { AssetCategoryView, AssetCustodyView, AssetView } from '@work/assets/contracts';

import { headingOf, personCells, personColumns, reportTitle, sheetTitle } from './cells';
import { profilesOf, type PeopleRead } from './people-reports';
import { daysBetween, type ReportRequest } from './request';
import {
  employmentInScope,
  inBatches,
  may,
  must,
  nameIn,
  scoped,
  workforceFor,
  type Employee,
  type Workforce,
} from './sources';
import type { CellValue, Sheet } from './xlsx';

/**
 * Two people reports the leading HR systems give most often (owner pick, 13 Dec 2026): birthdays
 * and work anniversaries coming up, and the company assets each employee holds.
 *
 * A date of birth comes from a person's file only for a reader allowed sensitive fields; the
 * assets and who holds them only for a reader allowed those Assets reads. A part the reader may
 * not see is left out and the heading says so.
 */

// Birthdays and work anniversaries -----------------------------------------------------------------

export interface Occasion {
  readonly employee: Employee;
  readonly what: 'birthday' | 'anniversary';
  readonly date: string;
  readonly years: number;
}

const isLeap = (year: number): boolean => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

/** The day in `year` that `date` comes round again; 29 February is kept on 28 February. */
const inYear = (date: string, year: number): string => {
  const monthDay = date.slice(5, 10);
  const day = monthDay === '02-29' && !isLeap(year) ? '02-28' : monthDay;
  return `${String(year)}-${day}`;
};

/** Every time `date` comes round inside the window, with how many years it has been. */
export const occasionsOf = (
  date: string | undefined,
  from: string,
  to: string,
): { readonly date: string; readonly years: number }[] => {
  if (date === undefined || !/^\d{4}-\d{2}-\d{2}/u.test(date)) return [];
  const born = Number(date.slice(0, 4));
  const out: { date: string; years: number }[] = [];
  for (let year = Number(from.slice(0, 4)); year <= Number(to.slice(0, 4)); year += 1) {
    const on = inYear(date, year);
    if (on >= from && on <= to && year > born) out.push({ date: on, years: year - born });
  }
  return out;
};

/** Birthdays and work anniversaries in the window, also what Home's "Coming up" shows. */
export const occasionsIn = async (
  request: ReportRequest,
  shared?: PeopleRead,
): Promise<{
  readonly workforce: Workforce;
  readonly occasions: readonly Occasion[];
  readonly birthSeen: boolean;
}> => {
  const { from, to } = request;
  const workforce = shared?.workforce ?? (await workforceFor(request, from));
  const people = scoped(workforce).filter((employee) => employee.status !== 'ended');
  const profiles = shared?.profiles ?? (await profilesOf(people)).profiles;
  const occasions: Occasion[] = people.flatMap((employee) => [
    ...occasionsOf(profiles.get(employee.personId)?.person.dateOfBirth, from, to).map(
      (o): Occasion => ({ employee, what: 'birthday', ...o }),
    ),
    ...occasionsOf(employee.originalHireDate, from, to).map((o): Occasion => ({
      employee,
      what: 'anniversary',
      ...o,
    })),
  ]);
  const birthSeen = [...profiles.values()].some((p) => p.person.dateOfBirth !== undefined);
  return { workforce, occasions, birthSeen };
};

export const birthdays = async (request: ReportRequest): Promise<Sheet[]> => {
  const { t } = request;
  const { workforce, occasions: found, birthSeen } = await occasionsIn(request);
  const occasions = [...found];
  const people = scoped(workforce).filter((employee) => employee.status !== 'ended');
  return [
    {
      name: sheetTitle(t, 'birthdays'),
      heading: headingOf(request, reportTitle(t, 'birthdays'), {
        workforce,
        notes: birthSeen || people.length === 0 ? [] : [t('admin.reports.heading.someWithheld')],
      }),
      columns: [
        ...personColumns(t),
        { header: t('admin.reports.column.what'), width: 20 },
        { header: t('admin.reports.column.date'), kind: 'date' },
        { header: t('admin.reports.column.years'), kind: 'integer' },
        { header: t('admin.reports.column.daysLeft'), kind: 'integer' },
      ],
      rows: occasions
        .sort(
          (a, b) =>
            a.date.localeCompare(b.date) || a.employee.number.localeCompare(b.employee.number),
        )
        .map((o): CellValue[] => [
          ...personCells(o.employee, o.employee.employmentId),
          t(`admin.reports.value.${o.what}`),
          o.date,
          o.years,
          daysBetween(request.today, o.date),
        ]),
    },
  ];
};

// Assets held by employees -------------------------------------------------------------------------

const ASSET_PAGES = 20;
const ASSET_PAGE = 100;

/** The whole inventory, page by page (Assets pages with `pageSize`). */
const inventory = async (): Promise<{ readonly items: AssetView[]; readonly cut: boolean }> => {
  const items: AssetView[] = [];
  for (let page = 1; page <= ASSET_PAGES; page += 1) {
    const answer = await must<{ readonly items: readonly AssetView[]; readonly total: number }>(
      `/assets?page=${String(page)}&pageSize=${String(ASSET_PAGE)}`,
    );
    items.push(...answer.items);
    if (answer.items.length < ASSET_PAGE || items.length >= answer.total) {
      return { items, cut: false };
    }
  }
  return { items, cut: true };
};

interface Held {
  readonly asset: AssetView;
  readonly employmentId: string;
  readonly issuedOn: string;
  readonly days?: number;
  readonly note?: string;
}

/** The assets somebody in scope holds now, from each asset's custody chain. */
const heldOf = (
  live: readonly AssetView[],
  custody: readonly AssetCustodyView[],
  workforce: Workforce,
): Held[] =>
  custody.flatMap((chain, index) => {
    const asset = live[index];
    const current = chain.current;
    if (asset === undefined || current === undefined) return [];
    if (!employmentInScope(workforce, current.employmentId)) return [];
    return [
      {
        asset,
        employmentId: current.employmentId,
        issuedOn: current.issuedOn,
        ...(current.daysOutstanding === undefined ? {} : { days: current.daysOutstanding }),
        ...(current.issueNote === undefined ? {} : { note: current.issueNote }),
      },
    ];
  });

export const assetsHeld = async (request: ReportRequest): Promise<Sheet[]> => {
  const { t, language, from: asOf } = request;
  const [workforce, assets, categories] = await Promise.all([
    workforceFor(request, asOf),
    inventory(),
    may<readonly AssetCategoryView[]>('/assets/categories'),
  ]);
  const live = assets.items.filter((asset) => asset.status !== 'retired');
  const custody = await inBatches(live, 8, async (asset) =>
    must<AssetCustodyView>(`/assets/${encodeURIComponent(asset.assetId)}/custody?asAt=${asOf}`),
  );
  const held = heldOf(live, custody, workforce);
  const kind = (id: string): string => {
    const found = categories?.find((c) => c.assetCategoryId === id);
    return found === undefined ? '' : (nameIn(found.name, language) ?? found.code);
  };
  const number = (id: string): string => workforce.byEmployment.get(id)?.number ?? id;
  return [
    {
      name: sheetTitle(t, 'assets'),
      heading: headingOf(request, reportTitle(t, 'assets-held'), {
        workforce,
        notes: assets.cut ? [t('admin.reports.heading.cut')] : [],
      }),
      columns: [
        ...personColumns(t),
        { header: t('admin.reports.column.assetKind'), width: 18 },
        { header: t('admin.reports.column.assetTag'), width: 14 },
        { header: t('admin.reports.column.serialNumber'), width: 18 },
        { header: t('admin.reports.column.detail'), width: 28 },
        { header: t('admin.reports.column.issuedOn'), kind: 'date' },
        { header: t('admin.reports.column.daysHeld'), kind: 'integer' },
        { header: t('admin.reports.column.note'), width: 24 },
      ],
      rows: held
        .sort((a, b) => number(a.employmentId).localeCompare(number(b.employmentId)))
        .map((h): CellValue[] => [
          ...personCells(workforce.byEmployment.get(h.employmentId), h.employmentId),
          kind(h.asset.assetCategoryId),
          h.asset.assetTag,
          h.asset.serialNumber,
          h.asset.description,
          h.issuedOn,
          h.days,
          h.note,
        ]),
    },
  ];
};
