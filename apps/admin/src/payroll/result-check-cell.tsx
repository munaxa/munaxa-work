import type { ReactNode } from 'react';
import type { PayrollResultView } from '@work/payroll/contracts';

import { TD } from '@munaxa/ui';

import { markResultChecked } from './actions';
import type { PayrollProps } from './frame';

/**
 * HR's "checked" tick on a pay run's employees (owner, 17 Dec 2026). Kept apart from the results
 * table, which only reads: this is the one form on that list, and it changes no money.
 */

export interface ResultChecks {
  /** Each ticked result, with "Checked by … on …" for its tooltip (review L-2). */
  readonly checked: ReadonlyMap<string, string>;
  readonly canMark: boolean;
  readonly back: string;
}

/** The tick: checked or not, and the button that changes it for a person who may. */
export const CheckCell = ({
  t,
  result,
  checks,
}: PayrollProps & {
  readonly result: PayrollResultView;
  readonly checks: ResultChecks;
}): ReactNode => {
  const checked = checks.checked.has(result.payrollResultId);
  const mark = (
    <span
      className={
        checked ? 'font-bold text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground'
      }
      aria-label={t(checked ? 'admin.payrollRunPage.checked' : 'admin.payrollRunPage.notChecked')}
      title={checks.checked.get(result.payrollResultId) ?? t('admin.payrollRunPage.notChecked')}
    >
      {checked ? '✓' : '○'}
    </span>
  );
  return (
    <TD className="whitespace-nowrap">
      {checks.canMark ? (
        <form action={markResultChecked} className="inline">
          <input type="hidden" name="back" value={checks.back} />
          <input type="hidden" name="payrollResultId" value={result.payrollResultId} />
          <input type="hidden" name="checked" value={checked ? 'false' : 'true'} />
          <button
            type="submit"
            className="inline-flex h-8 min-w-8 items-center justify-center rounded-lg border border-border px-2 text-sm hover:bg-muted"
          >
            {mark}
          </button>
        </form>
      ) : (
        mark
      )}
    </TD>
  );
};
