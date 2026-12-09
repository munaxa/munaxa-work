import type { EmploymentView } from '@work/employment/contracts';
import type {
  OrganizationTree,
  OrganizationTreeNode,
  OrganizationUnitView,
  PositionView,
} from '@work/organization/contracts';

import { apiOutcome } from '../shell/api-request';
import type { Language } from '../shell/locale';

/**
 * What a report reads, always as the signed-in person.
 *
 * Every figure in a report comes from the same Work API reads the screens use, with the person's
 * own sign-in. A report never sees more than its reader could open screen by screen; the API checks
 * every read, and a read it refuses is a section the report leaves out or a report it refuses.
 *
 * Lists are read page by page up to a ceiling. A report that hit the ceiling says so on its first
 * sheet rather than passing for the whole company.
 */

/** Why a report could not be made. Each has its own sentence on the Reports page. */
export type Refusal = 'unauthenticated' | 'forbidden' | 'mfa-required' | 'unavailable';

export class ReportRefused extends Error {
  public constructor(public readonly reason: Refusal) {
    super(reason);
  }
}

const refusalOf = (kind: string): Refusal =>
  kind === 'unauthenticated' || kind === 'no-membership'
    ? 'unauthenticated'
    : kind === 'forbidden'
      ? 'forbidden'
      : kind === 'mfa-required'
        ? 'mfa-required'
        : 'unavailable';

/** One read the report cannot do without. Refused means the whole report is refused. */
export const must = async <TValue>(path: string): Promise<TValue> => {
  const answer = await apiOutcome<TValue>(path);
  if (answer.kind === 'ok') return answer.value;
  throw new ReportRefused(refusalOf(answer.kind));
};

/** One read the report can do without: a section left out, never a refusal. */
export const may = async <TValue>(path: string): Promise<TValue | undefined> => {
  const answer = await apiOutcome<TValue>(path);
  return answer.kind === 'ok' ? answer.value : undefined;
};

interface Paged<TItem> {
  readonly items: readonly TItem[];
  readonly total?: number;
}

const itemsOf = <TItem>(answer: Paged<TItem> | readonly TItem[]): readonly TItem[] =>
  Array.isArray(answer) ? answer : (answer as Paged<TItem>).items;

export interface Pages<TItem> {
  readonly items: readonly TItem[];
  /** True when the ceiling stopped the reading before the list ended. */
  readonly cut: boolean;
}

interface PageOptions {
  readonly size?: number;
  readonly pages?: number;
  readonly required?: boolean;
}

const totalOf = <TItem>(value: Paged<TItem> | readonly TItem[]): number | undefined =>
  Array.isArray(value) ? undefined : (value as Paged<TItem>).total;

/** What one page said: its rows, or that it could not be read. */
const readPage = async <TItem>(
  path: string,
  page: number,
  size: number,
): Promise<
  { readonly items: readonly TItem[]; readonly total?: number } | { readonly refused: string }
> => {
  const join = path.includes('?') ? '&' : '?';
  const answer = await apiOutcome<Paged<TItem> | readonly TItem[]>(
    `${path}${join}page=${String(page)}&size=${String(size)}`,
  );
  if (answer.kind !== 'ok') return { refused: answer.kind };
  const total = totalOf(answer.value);
  return { items: itemsOf(answer.value), ...(total === undefined ? {} : { total }) };
};

/** The first page failed: a refusal for a list the report needs, nothing for one it can skip. */
const firstPageFailed = (kind: string, required: boolean): undefined => {
  if (required) throw new ReportRefused(refusalOf(kind));
  return undefined;
};

const lastPage = (
  answer: { readonly items: readonly unknown[]; readonly total?: number },
  read: number,
  size: number,
): boolean => answer.items.length < size || (answer.total !== undefined && read >= answer.total);

/**
 * Every page of a list, up to `pages` pages of `size`. The first page must answer; a later page
 * that fails ends the reading and marks the result as cut, so a report never silently shrinks.
 */
export const allPages = async <TItem>(
  path: string,
  { size = 100, pages = 50, required = true }: PageOptions = {},
): Promise<Pages<TItem> | undefined> => {
  const items: TItem[] = [];
  for (let page = 1; page <= pages; page += 1) {
    const answer = await readPage<TItem>(path, page, size);
    if ('refused' in answer) {
      return page === 1 ? firstPageFailed(answer.refused, required) : { items, cut: true };
    }
    items.push(...answer.items);
    if (lastPage(answer, items.length, size)) return { items, cut: false };
  }
  return { items, cut: true };
};

/** At most `limit` promises at a time, in order. For reads made one per person or per result. */
export const inBatches = async <TInput, TOutput>(
  inputs: readonly TInput[],
  limit: number,
  work: (input: TInput) => Promise<TOutput>,
): Promise<TOutput[]> => {
  const out: TOutput[] = new Array<TOutput>(inputs.length);
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, inputs.length) }, async () => {
    while (next < inputs.length) {
      const index = next;
      next += 1;
      out[index] = await work(inputs[index] as TInput);
    }
  });
  await Promise.all(runners);
  return out;
};

/** A name in the reader's language, falling back to the other one. */
export const nameIn = (
  name:
    { readonly en?: string; readonly ar?: string } | Readonly<Record<string, string>> | undefined,
  language: Language,
): string | undefined => {
  if (name === undefined) return undefined;
  const record = name as Readonly<Record<string, string | undefined>>;
  const preferred = record[language]?.trim();
  if (preferred !== undefined && preferred !== '') return preferred;
  const other = record[language === 'ar' ? 'en' : 'ar']?.trim();
  return other === undefined || other === '' ? undefined : other;
};

/** One employee as every report names them. */
export interface Employee {
  readonly employmentId: string;
  readonly personId: string;
  readonly number: string;
  /** Absent when the reader may not read people: the report shows the number alone. */
  readonly name?: string;
  readonly unitId?: string;
  readonly department?: string;
  readonly positionId?: string;
  readonly position?: string;
  readonly managerEmploymentId?: string;
  readonly status: string;
  readonly typeCode: string;
  readonly categoryCode?: string;
  readonly startDate: string;
  readonly originalHireDate: string;
  readonly endDate?: string;
  readonly endReasonCode?: string;
}

export interface Workforce {
  readonly byEmployment: ReadonlyMap<string, Employee>;
  /** Everybody read, in employee-number order. */
  readonly all: readonly Employee[];
  readonly cut: boolean;
  /** The units of the chosen department and everything under it, or nothing for all. */
  readonly scope?: ReadonlySet<string>;
  readonly departmentName?: string;
  /** The one employee the reader chose, or nothing for everybody in scope. */
  readonly only?: string;
}

const subtreeOf = (nodes: readonly OrganizationTreeNode[], into: Set<string>): void => {
  for (const node of nodes) {
    into.add(node.unit.id);
    subtreeOf(node.children, into);
  }
};

type Names = ReadonlyMap<string, string>;

/** Only the fields that are present: an absent value stays absent rather than `undefined`. */
const present = <TValue extends Record<string, unknown>>(
  value: TValue,
): { [K in keyof TValue]?: Exclude<TValue[K], undefined> } =>
  Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as {
    [K in keyof TValue]?: Exclude<TValue[K], undefined>;
  };

const placementOf = (job: EmploymentView, units: Names, positions: Names) => {
  const unit = job.assignment?.unitId;
  const position = job.assignment?.positionId;
  return {
    ...(unit === undefined ? {} : { unitId: unit, department: units.get(unit) ?? '' }),
    ...(position === undefined
      ? {}
      : { positionId: position, position: positions.get(position) ?? '' }),
  };
};

const employeeOf = (
  job: EmploymentView,
  language: Language,
  units: Names,
  positions: Names,
): Employee => ({
  employmentId: job.employmentId,
  personId: job.personId,
  number: job.employmentNumber,
  status: job.status,
  typeCode: job.employmentTypeCode,
  startDate: job.startDate,
  originalHireDate: job.originalHireDate,
  ...placementOf(job, units, positions),
  ...present({
    name: nameIn(job.personName, language),
    managerEmploymentId: job.managerEmploymentId,
    categoryCode: job.employmentCategoryCode,
    endDate: job.endDate,
    endReasonCode: job.endReasonCode,
  }),
});

const asOfQuery = (asOf: string | undefined, join: '?' | '&'): string =>
  asOf === undefined ? '' : `${join}asOf=${asOf}`;

/** The chosen department and every unit under it, as on the date. */
const scopeOf = async (unitId: string, asOf: string | undefined): Promise<Set<string>> => {
  const tree = await may<OrganizationTree>(
    `/organization/hierarchy?rootUnitId=${encodeURIComponent(unitId)}${asOfQuery(asOf, '&')}`,
  );
  const scope = new Set([unitId]);
  if (tree !== undefined) subtreeOf(tree.roots, scope);
  return scope;
};

const namesOf = async (
  language: Language,
): Promise<{ readonly units: Names; readonly positions: Names }> => {
  const [units, positions] = await Promise.all([
    allPages<OrganizationUnitView>('/organization/units', { required: false }),
    allPages<PositionView>('/organization/positions', { required: false }),
  ]);
  return {
    units: new Map(
      (units?.items ?? []).map((unit) => [unit.id, nameIn(unit.name, language) ?? unit.code]),
    ),
    positions: new Map(
      (positions?.items ?? []).map((position) => [
        position.id,
        nameIn(position.title, language) ?? position.code,
      ]),
    ),
  };
};

/**
 * The workforce as on `asOf`, named in the reader's language, with each person's department,
 * position and manager. When a department is chosen, `scope` holds it and every unit under it, so
 * a report on "Sales" includes the teams inside Sales.
 */
export const loadWorkforce = async (
  language: Language,
  {
    asOf,
    unitId,
    employmentId,
  }: { readonly asOf?: string; readonly unitId?: string; readonly employmentId?: string } = {},
): Promise<Workforce> => {
  const [jobs, names, scope] = await Promise.all([
    allPages<EmploymentView>(`/employments${asOfQuery(asOf, '?')}`),
    namesOf(language),
    unitId === undefined ? Promise.resolve(undefined) : scopeOf(unitId, asOf),
  ]);
  const all = (jobs?.items ?? [])
    .map((job) => employeeOf(job, language, names.units, names.positions))
    .sort((a, b) => a.number.localeCompare(b.number));

  return {
    byEmployment: new Map(all.map((employee) => [employee.employmentId, employee])),
    all,
    cut: jobs?.cut === true,
    ...(scope === undefined ? {} : { scope }),
    ...(unitId === undefined ? {} : { departmentName: names.units.get(unitId) ?? '' }),
    ...(employmentId === undefined ? {} : { only: employmentId }),
  };
};

/** Whether an employee is inside the chosen department (always, when none was chosen). */
export const inScope = (workforce: Workforce, employee: Employee | undefined): boolean =>
  (workforce.only === undefined || employee?.employmentId === workforce.only) &&
  (workforce.scope === undefined ||
    (employee?.unitId !== undefined && workforce.scope.has(employee.unitId)));

/** The employees in scope. */
export const scoped = (workforce: Workforce): readonly Employee[] =>
  workforce.all.filter((employee) => inScope(workforce, employee));

/** Whether a record about an employment belongs in the report. Unknown jobs only without a filter. */
export const employmentInScope = (workforce: Workforce, employmentId: string): boolean => {
  const employee = workforce.byEmployment.get(employmentId);
  return employee === undefined
    ? workforce.scope === undefined && workforce.only === undefined
    : inScope(workforce, employee);
};

/** Employed on a date: started on or before it and not ended before it. */
export const employedOn = (employee: Employee, date: string): boolean =>
  employee.status !== 'draft' &&
  employee.status !== 'pending_approval' &&
  employee.startDate <= date &&
  (employee.endDate === undefined || employee.endDate >= date);

/** A list the API answers either bare or as `{ items }`. */
export const listOf = <TItem>(
  answer: { readonly items: readonly TItem[] } | readonly TItem[] | undefined,
): readonly TItem[] =>
  answer === undefined
    ? []
    : Array.isArray(answer)
      ? answer
      : (answer as { readonly items: readonly TItem[] }).items;

/** The workforce for a report: on `asOf`, inside the department the reader chose. */
export const workforceFor = (
  request: {
    readonly language: Language;
    readonly unitId?: string;
    readonly employmentId?: string;
  },
  asOf?: string,
): Promise<Workforce> =>
  loadWorkforce(request.language, {
    ...(asOf === undefined ? {} : { asOf }),
    ...(request.unitId === undefined ? {} : { unitId: request.unitId }),
    ...(request.employmentId === undefined ? {} : { employmentId: request.employmentId }),
  });
