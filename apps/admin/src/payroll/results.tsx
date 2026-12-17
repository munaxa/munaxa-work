import type { ReactNode } from 'react';
import type { PayrollResultView } from '@work/payroll/contracts';

import { TD } from '@munaxa/ui';

import {
  Cell,
  Clear,
  Isolated,
  Money,
  PayrollSection,
  Refused,
  Row,
  Rows,
  shownOf,
  type PayrollProps,
} from './frame';
import { amountOf, count, reference } from './exact';
import type { Language } from './locale';
import type { Listing } from './api';
import { CheckCell, type ResultChecks } from './result-check-cell';

/**
 * What each employment on this run was paid, and the way into one result.
 *
 * **This is the withheld state Payroll separates its permissions for.** `payroll.read` sees that a
 * run covered fourteen hundred people; `payroll.read-result` sees what a named person was paid. A
 * caller holding the first and not the second reads the run and is refused this section — and the
 * screen says *refused*, naming the permission's own sentence, because "no results" on a run whose
 * own `resultCount` says otherwise is the most misleading thing this screen could print.
 *
 * **Every figure is published.** Gross, total deductions and net are three separate
 * `MoneyAmountView`s the module calculated and froze; net is never gross minus deductions here, no
 * column is totalled, and no two currencies are ever added — Payroll publishes one result per
 * currency and refuses to total across them, so a screen that summed a column would be inventing a
 * figure the domain declines to produce.
 */

export interface ResultsProps extends PayrollProps {
  readonly language: Language;
  /**
   * Which results HR has marked as checked, and whether this person may mark them (17 Dec 2026).
   * Absent hides the column.
   */
  readonly checks?: ResultChecks;
  /** Employment to person name, where the reader may see it; the identifier is shown otherwise. */
  readonly names?: ReadonlyMap<string, string>;
}

const ResultRow = ({
  t,
  language,
  names,
  checks,
  result,
}: ResultsProps & { readonly result: PayrollResultView }): ReactNode => (
  <Row>
    {checks === undefined ? null : <CheckCell t={t} result={result} checks={checks} />}
    {/* The person is what identifies the row, so it is the link. Payroll holds no name; the name
        comes from Employment where the reader may see it (F21), else the identifier is shown whole. */}
    <TD
      className={
        names?.has(result.employmentId)
          ? 'whitespace-nowrap'
          : 'whitespace-nowrap font-mono text-xs'
      }
    >
      <a
        href={`/payroll/results/${result.payrollResultId}?lang=${language}&run=${encodeURIComponent(result.payrollRunId)}`}
        className="underline underline-offset-4"
      >
        <Isolated>{names?.get(result.employmentId) ?? reference(result.employmentId)}</Isolated>
      </a>
    </TD>
    <Cell numeric>
      <Money amount={amountOf(result.gross)} />
    </Cell>
    <Cell numeric>
      <Money amount={amountOf(result.totalDeductions)} />
    </Cell>
    <Cell numeric>
      <Money amount={amountOf(result.net)} />
    </Cell>
    <Cell>
      <Isolated>{count(result.calculationVersion)}</Isolated>
    </Cell>
    <Cell>
      {result.finalized ? t('payroll.status.finalized') : t('payroll.label.notFinalized')}
    </Cell>
  </Row>
);

export const ResultsSection = ({
  t,
  language,
  names,
  checks,
  results,
}: ResultsProps & { readonly results: Listing<PayrollResultView> | undefined }): ReactNode => {
  const title = t('payroll.label.results');

  if (results === undefined) {
    return <Refused t={t} title={title} reason="payroll.label.figuresWithheld" />;
  }
  if (results.items.length === 0) {
    return <Clear t={t} title={title} message="payroll.label.noResults" />;
  }

  return (
    <PayrollSection title={title} description={shownOf(results)}>
      {checks === undefined ? null : (
        <p className="text-sm text-muted-foreground">
          {t('admin.payrollRunPage.checkedCount')
            .replace(
              '{checked}',
              String(results.items.filter((one) => checks.checked.has(one.payrollResultId)).length),
            )
            .replace('{total}', String(results.items.length))}
        </p>
      )}
      <Rows
        headings={[
          ...(checks === undefined ? [] : [t('admin.payrollRunPage.checkedColumn')]),
          t('payroll.label.employment'),
          t('payroll.label.gross'),
          t('payroll.label.totalDeductions'),
          t('payroll.label.net'),
          t('payroll.label.calculationVersion'),
          t('payroll.label.finalized'),
        ]}
        numeric={checks === undefined ? [1, 2, 3] : [2, 3, 4]}
      >
        {results.items.map((result) => (
          <ResultRow
            key={result.payrollResultId}
            t={t}
            language={language}
            {...(names === undefined ? {} : { names })}
            {...(checks === undefined ? {} : { checks })}
            result={result}
          />
        ))}
      </Rows>
      <p className="text-xs text-muted-foreground">{t('payroll.label.oneResultPerCurrency')}</p>
    </PayrollSection>
  );
};
