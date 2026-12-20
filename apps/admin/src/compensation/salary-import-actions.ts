'use server';

import type { CompensationComponentView, CompensationPlanView } from '@work/compensation/contracts';

import { readSheet, MAX_UPLOAD_BYTES } from '../attendance/sheet-read';
import { exponentOf } from '../payroll/currency';
import { apiRead } from '../shell/api-request';
import { apiSend } from '../shell/api-write';
import { jobPeople } from '../shell/choices';
import { isLanguage } from '../shell/locale';

import { payBasis } from './setup-forms';
import {
  salaryRowsOf,
  type Lookups,
  type SalaryProblem,
  type SalaryRow,
} from './salary-import-rows';

/**
 * Settings > Pay > Imports (owner test 20 Dec 2026): check a filled salary template, show which
 * rows are fine and which are not, then import the fine ones. Both steps read with the signed-in
 * person's own rights; the import goes through Compensation's own bulk load, so every row follows
 * the same rules (and approval) as a salary entered by hand.
 */

export type SalaryImportState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'refused'; readonly problem: string }
  | {
      readonly kind: 'preview';
      readonly rows: readonly SalaryRow[];
      readonly problems: readonly SalaryProblem[];
    }
  | {
      readonly kind: 'done';
      readonly created: number;
      readonly skipped: number;
      readonly failed: number;
    };

const MAX_ROWS = 500;

interface Page<TItem> {
  readonly items: readonly TItem[];
}

const lookupsFor = async (language: 'en' | 'ar'): Promise<Lookups | undefined> => {
  const [people, plans, components] = await Promise.all([
    jobPeople(language, { photos: false }),
    apiRead<Page<CompensationPlanView>>('/compensation/plans'),
    apiRead<Page<CompensationComponentView>>('/compensation/components'),
  ]);
  const items = components?.items ?? [];
  const { plan } = payBasis(plans?.items ?? [], items);
  if (plan === undefined) return undefined;
  const usable = items.filter((item) => item.status === 'published' || item.status === 'active');
  return {
    currency: plan.defaultCurrencyCode,
    people: new Map(
      people
        .filter((person) => person.number !== '' && !person.ended)
        .map(
          (person) =>
            [
              person.number.trim().toLowerCase(),
              {
                employmentId: person.employmentId,
                who: `${person.name ?? ''} (${person.number})`.trim(),
              },
            ] as const,
        ),
    ),
    items: new Map(
      usable.flatMap((item) =>
        [item.name.en, item.name.ar, item.code].map(
          (name) =>
            [
              name.trim().toLowerCase(),
              {
                componentId: item.componentId,
                name: language === 'ar' ? item.name.ar : item.name.en,
              },
            ] as const,
        ),
      ),
    ),
  };
};

const languageOf = (form: FormData): 'en' | 'ar' => {
  const asked = form.get('lang');
  return typeof asked === 'string' && isLanguage(asked) ? asked : 'en';
};

export const previewSalaryImport = async (
  _previous: SalaryImportState,
  form: FormData,
): Promise<SalaryImportState> => {
  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
    return { kind: 'refused', problem: 'unreadable' };
  }
  const sheet = readSheet(Buffer.from(await file.arrayBuffer()));
  if (sheet === undefined) return { kind: 'refused', problem: 'unreadable' };
  const lookups = await lookupsFor(languageOf(form));
  if (lookups === undefined) return { kind: 'refused', problem: 'noPlan' };
  const parsed = salaryRowsOf(sheet, lookups);
  if (parsed === undefined) return { kind: 'refused', problem: 'notTemplate' };
  if (parsed.rows.length > MAX_ROWS) return { kind: 'refused', problem: 'tooMany' };
  return { kind: 'preview', rows: parsed.rows, problems: parsed.problems };
};

interface Sent {
  readonly employmentId: string;
  readonly componentId: string;
  readonly amountMinor: string;
  readonly effectiveFrom: string;
}

const sentRows = (form: FormData): readonly Sent[] => {
  try {
    const sent = form.get('rows');
    const parsed: unknown = JSON.parse(typeof sent === 'string' ? sent : '[]');
    return Array.isArray(parsed) ? (parsed as Sent[]).slice(0, MAX_ROWS) : [];
  } catch {
    return [];
  }
};

const doneOf = (
  value: { rowsCreated: number; rowsSkipped: number; rowsFailed: number } | undefined,
): SalaryImportState => ({
  kind: 'done',
  created: value?.rowsCreated ?? 0,
  skipped: value?.rowsSkipped ?? 0,
  failed: value?.rowsFailed ?? 0,
});

const usable = (row: Sent, people: ReadonlySet<string>, items: ReadonlySet<string>): boolean =>
  people.has(row.employmentId) &&
  items.has(row.componentId) &&
  /^\d{1,18}$/u.test(row.amountMinor) &&
  /^\d{4}-\d{2}-\d{2}$/u.test(row.effectiveFrom);

/** The checked rows, each looked up again: the browser's copy is never trusted on its own. */
export const importSalaryRows = async (
  _previous: SalaryImportState,
  form: FormData,
): Promise<SalaryImportState> => {
  const lookups = await lookupsFor(languageOf(form));
  if (lookups === undefined) return { kind: 'refused', problem: 'noPlan' };
  const people = new Set([...lookups.people.values()].map((one) => one.employmentId));
  const items = new Set([...lookups.items.values()].map((one) => one.componentId));
  const rows = sentRows(form).filter((row) => usable(row, people, items));
  if (rows.length === 0) return { kind: 'refused', problem: 'nothing' };
  const outcome = await apiSend<{
    readonly rowsCreated: number;
    readonly rowsSkipped: number;
    readonly rowsFailed: number;
  }>('POST', '/compensation/imports', {
    source: 'csv',
    sourceLabel: 'Salary template',
    rows: rows.map((row) => ({
      employmentId: row.employmentId,
      componentId: row.componentId,
      amount: {
        amountMinor: row.amountMinor,
        currencyCode: lookups.currency,
        currencyExponent: exponentOf(lookups.currency),
      },
      effectiveFrom: row.effectiveFrom,
      sourceId: `sheet:${row.employmentId}:${row.componentId}:${row.effectiveFrom}`,
    })),
  });
  if (outcome.kind !== 'ok') {
    return { kind: 'refused', problem: outcome.status === 403 ? 'notAllowed' : 'failed' };
  }
  return doneOf(outcome.value);
};
