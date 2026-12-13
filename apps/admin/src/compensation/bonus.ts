import type {
  CompensationComponentView,
  RecurringCompensationView,
} from '@work/compensation/contracts';

import { exponentOf, minorUnits } from '../payroll/currency';
import { fromMinor } from '../reports/cells';
import { allPages, employedOn, listOf, loadWorkforce, may, scoped } from '../reports/sources';
import type { Employee } from '../reports/sources';
import type { Language } from '../shell/locale';

/**
 * "Add a bonus" (owner, 13 Dec 2026): a fixed amount, or a multiple of each person's own salary
 * (1×, 2×, 2.5×, any number with up to two decimals), for one person, a department or the whole
 * company. HR chooses each time whether the multiple is of the basic salary or of the full fixed
 * monthly pay. HR sees every person's amount before sending; a second person approves each one in
 * Compensation; Payroll pays it on its own payslip line in the month it is payable.
 *
 * Every amount is worked out here from the salaries Compensation publishes, as exact minor units,
 * rounded half up to the fils. The same work is done again when HR presses Send, so what is
 * recorded never comes from the browser.
 */

export type BonusScope = 'person' | 'department' | 'company';
export type BonusMode = 'fixed' | 'times';
export type BonusBasis = 'basic' | 'fixed';

export interface BonusRequest {
  readonly scope: BonusScope;
  readonly employmentId?: string;
  readonly unitId?: string;
  readonly mode: BonusMode;
  /** Typed by HR in dinars, for a fixed amount. */
  readonly amount?: string;
  /** Typed by HR, for a multiple of salary: "2.5". */
  readonly times?: string;
  readonly basis: BonusBasis;
  readonly payableOn: string;
  readonly componentId: string;
  readonly note?: string;
}

export type BonusProblem = 'scope' | 'amount' | 'times' | 'date' | 'component';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const DATE = /^\d{4}-\d{2}-\d{2}$/u;
/** Up to two decimals, more than zero and at most 24 months' salary. */
const TIMES = /^(\d{1,2})(?:\.(\d{1,2}))?$/u;
const MOST_TIMES_HUNDREDTHS = 2400n;
/** Recurring items that are not pay for work, so never part of the full fixed pay. */
const NOT_WAGE = new Set(['jo.expense_reimbursement', 'jo.overtime', 'jo.end_of_service']);
const COUNTED = new Set(['approved', 'not_required']);

/** "2.5" as hundredths (250), or undefined when it is not a usable multiple. */
export const hundredthsOf = (times: string | undefined): bigint | undefined => {
  const match = TIMES.exec((times ?? '').trim());
  if (match === null) return undefined;
  const value = BigInt(match[1] ?? '0') * 100n + BigInt((match[2] ?? '').padEnd(2, '0'));
  return value > 0n && value <= MOST_TIMES_HUNDREDTHS ? value : undefined;
};

/** `base × hundredths ÷ 100`, rounded half up, exactly. */
export const timesOf = (baseMinor: bigint, hundredths: bigint): bigint =>
  (baseMinor * hundredths * 2n + 100n) / 200n;

const isId = (value: string | undefined): value is string =>
  value !== undefined && UUID.test(value);

const scopeProblem = (request: BonusRequest): BonusProblem | undefined => {
  if (request.scope === 'person' && !isId(request.employmentId)) return 'scope';
  if (request.scope === 'department' && !isId(request.unitId)) return 'scope';
  return undefined;
};

const amountProblem = (request: BonusRequest, currency: string): BonusProblem | undefined => {
  if (request.mode === 'times')
    return hundredthsOf(request.times) === undefined ? 'times' : undefined;
  const minor = minorUnits((request.amount ?? '').trim(), currency);
  return minor === undefined || BigInt(minor) <= 0n ? 'amount' : undefined;
};

/** What is wrong with the request before anything is read, if anything. */
export const problemOf = (request: BonusRequest, currency = 'JOD'): BonusProblem | undefined => {
  if (!isId(request.componentId)) return 'component';
  if (!DATE.test(request.payableOn)) return 'date';
  return scopeProblem(request) ?? amountProblem(request, currency);
};

/** The pay a multiple is taken of: the basic salary, or every recurring item paid for work. */
export const baseOf = (
  records: readonly RecurringCompensationView[],
  components: ReadonlyMap<string, CompensationComponentView>,
  basis: BonusBasis,
): bigint =>
  records
    .filter((record) => COUNTED.has(record.approvalState))
    .filter((record) => {
      const component = components.get(record.componentId);
      if (basis === 'basic') return component?.kind === 'base';
      return component?.kind !== 'one_time' && !NOT_WAGE.has(component?.payrollTreatmentCode ?? '');
    })
    .reduce((sum, record) => sum + BigInt(record.amount.amountMinor), 0n);

export interface BonusLine {
  readonly employee: Employee;
  /** The salary the multiple was taken of; absent for a fixed amount. */
  readonly baseMinor?: bigint;
  /** What this person gets; absent when they have no salary to take a multiple of. */
  readonly amountMinor?: bigint;
}

export interface BonusPreview {
  readonly lines: readonly BonusLine[];
  readonly currency: string;
  readonly exponent: number;
  readonly totalMinor: bigint;
}

export const lineFor = (
  request: BonusRequest,
  employee: Employee,
  records: readonly RecurringCompensationView[],
  components: ReadonlyMap<string, CompensationComponentView>,
  currency: string,
): BonusLine => {
  if (request.mode === 'fixed') {
    const minor = minorUnits((request.amount ?? '').trim(), currency);
    return { employee, ...(minor === undefined ? {} : { amountMinor: BigInt(minor) }) };
  }
  const base = baseOf(records, components, request.basis);
  const hundredths = hundredthsOf(request.times) ?? 0n;
  return base > 0n
    ? { employee, baseMinor: base, amountMinor: timesOf(base, hundredths) }
    : { employee };
};

/** The one-time pay items a bonus can be paid as, published only. */
export const bonusComponents = (
  components: readonly CompensationComponentView[],
): CompensationComponentView[] =>
  components.filter(
    (one) => one.kind === 'one_time' && (one.status === 'published' || one.status === 'active'),
  );

type Listed<T> = { readonly items: readonly T[] } | readonly T[];

/** Who the bonus is for, as on its pay date, and each person's amount. */
export const previewBonus = async (
  request: BonusRequest,
  language: Language,
): Promise<BonusPreview> => {
  const on = request.payableOn;
  const [workforce, recurring, components] = await Promise.all([
    loadWorkforce(language, {
      asOf: on,
      ...(request.scope === 'department' && request.unitId !== undefined
        ? { unitId: request.unitId }
        : {}),
      ...(request.scope === 'person' && request.employmentId !== undefined
        ? { employmentId: request.employmentId }
        : {}),
    }),
    allPages<RecurringCompensationView>(`/compensation/recurring?effectiveOn=${on}`, { size: 200 }),
    may<Listed<CompensationComponentView>>('/compensation/components'),
  ]);
  const byId = new Map(listOf(components).map((c) => [c.componentId, c]));
  const people = scoped(workforce).filter((employee) => employedOn(employee, on));
  const mine = (id: string) => (recurring?.items ?? []).filter((r) => r.employmentId === id);
  const currency = recurring?.items[0]?.amount.currencyCode ?? 'JOD';
  const lines = people.map((employee) =>
    lineFor(request, employee, mine(employee.employmentId), byId, currency),
  );
  return {
    lines,
    currency,
    exponent: exponentOf(currency),
    totalMinor: lines.reduce((sum, line) => sum + (line.amountMinor ?? 0n), 0n),
  };
};

export const moneyText = (minor: bigint | undefined, exponent: number): string =>
  minor === undefined ? '' : (fromMinor(minor, exponent) ?? '');

const SCOPES: readonly BonusScope[] = ['person', 'department', 'company'];

/** The request from a form or an address, each value as typed; checked by `problemOf`. */
export const bonusRequestOf = (get: (name: string) => string | undefined): BonusRequest => {
  const scope = SCOPES.find((one) => one === get('scope')) ?? 'company';
  const value = (name: string): string | undefined => {
    const found = get(name)?.trim();
    return found === undefined || found === '' ? undefined : found;
  };
  const optional = (name: string, key: keyof BonusRequest) => {
    const found = value(name);
    return found === undefined ? {} : { [key]: found };
  };
  return {
    scope,
    mode: get('mode') === 'fixed' ? 'fixed' : 'times',
    basis: get('basis') === 'fixed' ? 'fixed' : 'basic',
    payableOn: value('payableOn') ?? '',
    componentId: value('componentId') ?? '',
    ...(scope === 'person' ? optional('employee', 'employmentId') : {}),
    ...(scope === 'department' ? optional('unit', 'unitId') : {}),
    ...optional('amount', 'amount'),
    ...optional('times', 'times'),
    ...optional('note', 'note'),
  };
};

/** The same request as an address, to go back and change it. */
export const bonusQueryOf = (request: BonusRequest): string => {
  const query = new URLSearchParams({
    scope: request.scope,
    mode: request.mode,
    basis: request.basis,
    payableOn: request.payableOn,
    componentId: request.componentId,
  });
  if (request.employmentId !== undefined) query.set('employee', request.employmentId);
  if (request.unitId !== undefined) query.set('unit', request.unitId);
  if (request.amount !== undefined) query.set('amount', request.amount);
  if (request.times !== undefined) query.set('times', request.times);
  if (request.note !== undefined) query.set('note', request.note);
  return query.toString();
};
