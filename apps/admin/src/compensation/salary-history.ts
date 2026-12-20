import type {
  CompensationAdjustmentView,
  CompensationApprovalChainView,
  CompensationComponentView,
  MoneyAmountView,
  RecurringCompensationView,
} from '@work/compensation/contracts';

import { actorJobs } from '../shell/actors';
import { apiRead } from '../shell/api-request';
import type { JobPerson } from '../shell/choices';

import { salaryElements } from './allowance-form';

/**
 * One employment's salary history (owner test 20 Dec 2026, item 10b): the starting salary and
 * every change after it, oldest first, with the amount before, why, who entered it and who
 * approved it. Read from Compensation's own records: a change never overwrites, it closes the old
 * period and opens a new one, so the history is simply the periods in order.
 *
 * Salaries are read only by holders of the salary viewer right; the server refuses anybody else.
 */

interface Page<TItem> {
  readonly items: readonly TItem[];
}

export interface SalaryLine {
  readonly recurringId: string;
  readonly componentId: string;
  readonly amount: MoneyAmountView;
  readonly previous?: MoneyAmountView;
  readonly effectiveFrom: string;
  readonly reason?: string;
  readonly note?: string;
  readonly enteredBy?: string;
  readonly approvedBy?: string;
  readonly approvalState: string;
}

export interface SalaryHistory {
  readonly employmentId: string;
  readonly lines: readonly SalaryLine[];
}

/** Approval states whose amount is the one in force afterwards. */
const IN_FORCE = new Set(['approved', 'not_required']);

const thousands = (digits: string): string => digits.replace(/\B(?=(\d{3})+(?!\d))/gu, ',');

export const salaryMoney = (amount: MoneyAmountView | undefined): string =>
  amount === undefined ? '—' : `${thousands(amount.amount)} ${amount.currencyCode}`;

/** "+150.000 JOD": the new amount less the one before, in the same currency only. */
export const differenceOf = (line: SalaryLine): string | undefined => {
  const { previous, amount } = line;
  if (previous === undefined || previous.currencyCode !== amount.currencyCode) return undefined;
  const minor = BigInt(amount.amountMinor) - BigInt(previous.amountMinor);
  const exponent = amount.currencyExponent;
  const size = (minor < 0n ? -minor : minor).toString().padStart(exponent + 1, '0');
  const whole = exponent === 0 ? size : `${size.slice(0, -exponent)}.${size.slice(-exponent)}`;
  return `${minor < 0n ? '-' : '+'}${thousands(whole)} ${amount.currencyCode}`;
};

/** Raises: changes to a higher amount than the one before. */
export const raisesOf = (lines: readonly SalaryLine[]): number =>
  lines.filter(
    (line) =>
      line.previous !== undefined &&
      BigInt(line.amount.amountMinor) > BigInt(line.previous.amountMinor),
  ).length;

const nameOf = (
  actor: string | undefined,
  people: ReadonlyMap<string, JobPerson>,
): string | undefined => {
  if (actor === undefined) return undefined;
  const job = people.get(actor);
  return job?.name ?? job?.number;
};

const lastApprover = (chain: CompensationApprovalChainView | undefined): string | undefined =>
  chain?.steps.filter((step) => step.decision === 'approved').at(-1)?.decidedBy;

interface Read {
  readonly rows: readonly RecurringCompensationView[];
  readonly approvers: readonly (string | undefined)[];
  readonly asked: ReadonlyMap<string, CompensationAdjustmentView>;
}

const readRows = async (
  employmentId: string,
  components: readonly CompensationComponentView[],
): Promise<Read | undefined> => {
  const salaryIds = new Set(salaryElements(components).map((one) => one.componentId));
  const id = encodeURIComponent(employmentId);
  const [recurring, adjustments] = await Promise.all([
    apiRead<Page<RecurringCompensationView>>(`/compensation/recurring?employmentId=${id}&size=200`),
    apiRead<Page<CompensationAdjustmentView>>(
      `/compensation/adjustments?employmentId=${id}&size=200`,
    ),
  ]);
  if (recurring === undefined) return undefined;
  const rows = recurring.items
    .filter((row) => salaryIds.has(row.componentId) && row.approvalState !== 'rejected')
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  const chains = await Promise.all(
    rows.map((row) =>
      apiRead<CompensationApprovalChainView>(
        `/compensation/approvals/recurring/${encodeURIComponent(row.recurringId)}`,
      ),
    ),
  );
  const asked = new Map(
    (adjustments?.items ?? []).map(
      (one) => [`${one.componentId ?? ''}|${one.effectiveFrom}`, one] as const,
    ),
  );
  return { rows, approvers: chains.map(lastApprover), asked };
};

type Defined<TValue> = { [Key in keyof TValue]?: Exclude<TValue[Key], undefined> };

const defined = <TValue extends Record<string, unknown>>(value: TValue): Defined<TValue> =>
  Object.fromEntries(
    Object.entries(value).filter(([, inner]) => inner !== undefined),
  ) as Defined<TValue>;

/** One employment's salary lines, oldest first; undefined when Compensation did not answer. */
export const loadSalaryHistory = async (
  employmentId: string,
  components: readonly CompensationComponentView[],
  faces: ReadonlyMap<string, JobPerson>,
  language: string,
): Promise<SalaryHistory | undefined> => {
  const read = await readRows(employmentId, components);
  if (read === undefined) return undefined;
  const people = await actorJobs(
    [...read.rows.map((row) => row.recordedBy), ...read.approvers],
    faces,
    language,
  );
  const before = new Map<string, MoneyAmountView>();
  const lines = read.rows.map((row, index): SalaryLine => {
    const previous = before.get(row.componentId);
    if (IN_FORCE.has(row.approvalState)) before.set(row.componentId, row.amount);
    const asked = read.asked.get(`${row.componentId}|${row.effectiveFrom}`);
    return {
      recurringId: row.recurringId,
      componentId: row.componentId,
      amount: row.amount,
      effectiveFrom: row.effectiveFrom,
      approvalState: row.approvalState,
      ...defined({
        previous,
        reason: row.reasonCode ?? asked?.reasonCode,
        note: asked?.note,
        enteredBy: nameOf(row.recordedBy, people),
        approvedBy: nameOf(read.approvers[index], people),
      }),
    };
  });
  return { employmentId, lines };
};
