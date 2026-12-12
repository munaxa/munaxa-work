import type { ProvidentFundView } from '@work/payroll/contracts';

import type { Translate } from '../shell/locale';
import { apiOutcome } from '../shell/api-request';
import { percentOf } from '../payroll/provident';
import { civil, personCells, personColumns } from './cells';
import type { ReportRequest } from './request';
import { employmentInScope, type Workforce } from './sources';
import type { CellValue, Column } from './xlsx';

/**
 * The provident fund's part of the pay audit (security review of work#154, L-4; ADR-0100): every
 * change to the fund's terms and every membership recorded, with who recorded it and when. Read
 * with `payroll.manage`; for a reader without it the sheet is empty with a note.
 */

export interface ProvidentChange {
  readonly employmentId?: string;
  readonly what: string;
  readonly detail: string;
  readonly effectiveFrom: string;
  readonly recordedBy: string;
  readonly recordedAt: string;
}

export const providentColumns = (t: Translate): Column[] => [
  ...personColumns(t),
  { header: t('admin.reports.column.what'), width: 18 },
  { header: t('admin.reports.column.detail'), width: 40 },
  { header: t('admin.reports.column.effectiveFrom'), kind: 'date' },
  { header: t('admin.reports.column.recordedBy'), width: 28 },
  { header: t('admin.reports.column.recordedOn'), kind: 'date' },
];

const termsChanges = (t: Translate, fund: ProvidentFundView): ProvidentChange[] =>
  fund.terms.map((terms) => ({
    what: t('admin.reports.value.providentTerms'),
    detail: t('admin.providentFund.current')
      .replace('{employee}', percentOf(terms.employeeBasisPoints))
      .replace('{company}', percentOf(terms.employerBasisPoints))
      .replace('{base}', t(`admin.providentFund.bases.${terms.base}`)),
    effectiveFrom: terms.effectiveFrom,
    recordedBy: terms.recordedBy,
    recordedAt: terms.recordedAt,
  }));

const memberChanges = (t: Translate, fund: ProvidentFundView): ProvidentChange[] =>
  fund.memberChanges.map((member) => ({
    employmentId: member.employmentId,
    what: t(
      member.leftOn === undefined
        ? 'admin.reports.value.providentJoined'
        : 'admin.reports.value.providentLeft',
    ),
    detail:
      member.leftOn === undefined
        ? t('admin.providentFund.since').replace('{date}', member.joinedOn)
        : t('admin.providentFund.between')
            .replace('{from}', member.joinedOn)
            .replace('{to}', member.leftOn),
    effectiveFrom: member.leftOn ?? member.joinedOn,
    recordedBy: member.recordedBy,
    recordedAt: member.recordedAt,
  }));

/** The changes recorded inside the report's dates; `undefined` when the fund cannot be read. */
export const providentChanges = async (
  request: ReportRequest,
  workforce: Workforce,
): Promise<readonly ProvidentChange[] | undefined> => {
  const answer = await apiOutcome<ProvidentFundView>('/payroll/provident-fund');
  if (answer.kind !== 'ok') return undefined;
  const fund = answer.value;
  return [...termsChanges(request.t, fund), ...memberChanges(request.t, fund)]
    .filter((change) => {
      const on = civil(change.recordedAt) ?? '';
      return (
        on >= request.from &&
        on <= request.to &&
        (change.employmentId === undefined || employmentInScope(workforce, change.employmentId))
      );
    })
    .sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
};

export const providentRow = (
  workforce: Workforce,
  change: ProvidentChange,
  recorder: string | undefined,
): CellValue[] => [
  ...(change.employmentId === undefined
    ? ['', '', '']
    : personCells(workforce.byEmployment.get(change.employmentId), change.employmentId)),
  change.what,
  change.detail,
  change.effectiveFrom,
  recorder ?? change.recordedBy,
  civil(change.recordedAt),
];
