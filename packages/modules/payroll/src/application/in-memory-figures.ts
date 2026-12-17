import { ConstraintViolation, paged, type Tables } from './in-memory-tables.js';
import type { DeductionLine, PayrollResultState } from '../domain/payroll-lines.js';
import type { PaymentInstruction } from '../domain/payroll-outputs.js';
import type { PayrollStores } from './payroll-ports.js';

/**
 * The stores that hold **figures**: results, lines, and the two outputs.
 *
 * Apart from the configuration and lifecycle stores because these are the ones that enforce
 * immutability. A finalized result or line cannot be removed here, exactly as the database trigger
 * refuses it (ADR-0066) — a fake more permissive than production would hide the bug the suites
 * exist to find.
 */
export const figureStores = (
  tables: Tables,
): Pick<
  PayrollStores,
  'results' | 'earnings' | 'deductions' | 'reconciliations' | 'accounting' | 'payments'
> => ({
  ...resultStores(tables),
  ...lineStores(tables),
  ...outputStores(tables),
});

const resultStores = (tables: Tables): Pick<PayrollStores, 'results'> => {
  const { results } = tables;

  return {
    results: {
      byId: (_transaction, id) => Promise.resolve(results.get(id)),
      forRun: (_transaction, runId, page) =>
        Promise.resolve(
          paged(
            [...results.values()].filter((result) => result.payrollRunId === runId),
            page,
          ),
        ),
      forEmployment: (_transaction, runId, employmentId) =>
        Promise.resolve(
          [...results.values()].filter(
            (result) => result.payrollRunId === runId && result.employmentId === employmentId,
          ),
        ),
      finalizedForEmployment: (_transaction, employmentId, limit) =>
        Promise.resolve(
          [...results.values()]
            .filter((result) => result.finalized && result.employmentId === employmentId)
            .reverse()
            .slice(0, limit),
        ),
      insertMany: (_transaction, batch) => {
        for (const result of batch) {
          // `payroll_result_unique_idx`, in memory. Without it a recalculation that forgot to
          // clear its prior rows leaves one person holding two results for one run — which is
          // exactly what happened, and what the real index would have raised 23505 for.
          const duplicate = [...results.values()].some(
            (held) =>
              held.payrollRunId === result.payrollRunId &&
              held.employmentId === result.employmentId &&
              held.currencyCode === result.currencyCode,
          );

          if (duplicate) throw new ConstraintViolation('23505');
          // Held as PostgreSQL returns it (result-rows.ts): the figures without their lines, which
          // are kept and read by the earning and deduction stores. A use case that needs the lines
          // must read them there, in memory as in production.
          results.set(result.payrollResultId, {
            ...result,
            earnings: [],
            deductions: [],
            finalized: false,
          });
        }
        return Promise.resolve();
      },
      clearRun: (_transaction, runId) => {
        removeResults(tables, (result) => result.payrollRunId === runId);
        return Promise.resolve();
      },
      clearEmployments: (_transaction, runId, employmentIds) => {
        const named = new Set(employmentIds);

        removeResults(
          tables,
          (result) => result.payrollRunId === runId && named.has(result.employmentId),
        );
        return Promise.resolve();
      },
    },
  };
};

/** Claim ids on finalized lines of runs that were not reversed, by employment. */
const paidClaimsOf = (
  tables: Tables,
  employmentIds: readonly string[],
): ReadonlyMap<string, ReadonlySet<string>> => {
  const out = new Map<string, Set<string>>();
  for (const held of tables.earnings) {
    const counts =
      held.finalized &&
      tables.runs.get(held.runId)?.reversedAt === undefined &&
      employmentIds.includes(held.line.employmentId);
    if (!counts) continue;
    const seen = out.get(held.line.employmentId) ?? new Set<string>();
    for (const id of held.line.detail.statutory?.claimIds ?? []) seen.add(id);
    out.set(held.line.employmentId, seen);
  }
  return out;
};

/** Claim ids on this run's lines already on a finalized, unreversed run's lines. */
const paidElsewhereOf = (tables: Tables, runId: string): readonly string[] => {
  const mine = tables.earnings.filter((held) => held.runId === runId);
  const paid = paidClaimsOf(
    { ...tables, earnings: tables.earnings.filter((held) => held.runId !== runId) },
    mine.map((held) => held.line.employmentId),
  );
  const found = new Set<string>();
  for (const held of mine) {
    for (const id of held.line.detail.statutory?.claimIds ?? []) {
      if (paid.get(held.line.employmentId)?.has(id) === true) found.add(id);
    }
  }
  return [...found].sort();
};

const lineStores = (tables: Tables): Pick<PayrollStores, 'earnings' | 'deductions'> => {
  const { earnings, deductions } = tables;

  return {
    earnings: {
      forResult: (_transaction, resultId) =>
        Promise.resolve(
          earnings.filter((held) => held.resultId === resultId).map((held) => held.line),
        ),
      paidClaimIds: (_transaction, employmentIds) =>
        Promise.resolve(paidClaimsOf(tables, employmentIds)),
      claimsPaidElsewhere: (_transaction, runId) => Promise.resolve(paidElsewhereOf(tables, runId)),
      insertMany: (_transaction, runId, lines) => {
        earnings.push(...lines.map((line) => ({ ...line, runId, finalized: false })));
        return Promise.resolve();
      },
      clearRun: (_transaction, runId) => {
        removeLines(earnings, (line) => line.runId === runId);
        return Promise.resolve();
      },
      clearEmployments: (_transaction, runId, employmentIds) => {
        removeLines(earnings, held(runId, employmentIds));
        return Promise.resolve();
      },
    },

    deductions: {
      forResult: (_transaction, resultId) =>
        Promise.resolve(
          deductions.filter((held) => held.resultId === resultId).map((held) => held.line),
        ),
      forResults: (_transaction, resultIds) => {
        const out = new Map<string, DeductionLine[]>();
        for (const held of deductions.filter((one) => resultIds.includes(one.resultId))) {
          out.set(held.resultId, [...(out.get(held.resultId) ?? []), held.line]);
        }
        return Promise.resolve(out);
      },
      insertMany: (_transaction, runId, lines) => {
        deductions.push(...lines.map((line) => ({ ...line, runId, finalized: false })));
        return Promise.resolve();
      },
      clearRun: (_transaction, runId) => {
        removeLines(deductions, (line) => line.runId === runId);
        return Promise.resolve();
      },
      clearEmployments: (_transaction, runId, employmentIds) => {
        removeLines(deductions, held(runId, employmentIds));
        return Promise.resolve();
      },
    },
  };
};

const outputStores = (
  tables: Tables,
): Pick<PayrollStores, 'reconciliations' | 'accounting' | 'payments'> => {
  const { reconciliations, accounting, payments } = tables;

  return {
    reconciliations: {
      forRun: (_transaction, runId) =>
        Promise.resolve(reconciliations.filter((held) => held.payrollRunId === runId)),
      insertMany: (_transaction, records) => {
        reconciliations.push(...records);
        return Promise.resolve();
      },
    },

    accounting: {
      forRun: (_transaction, runId, page) =>
        Promise.resolve(
          paged(
            accounting.filter((line) => line.payrollRunId === runId),
            page,
          ),
        ),
      insertMany: (_transaction, lines) => {
        accounting.push(...lines);
        return Promise.resolve();
      },
    },

    payments: {
      forRun: (_transaction, runId, page) =>
        Promise.resolve(
          paged(
            payments
              .filter((instruction) => instruction.payrollRunId === runId)
              .map((instruction) => withPrevious(tables, instruction)),
            page,
          ),
        ),
      insertMany: (_transaction, instructions) => {
        payments.push(...instructions);
        return Promise.resolve();
      },
    },
  };
};

interface HeldLine {
  readonly runId: string;
  readonly finalized: boolean;
  readonly line: { readonly employmentId?: string };
}

/** Matches the lines a named set of employments produced in one run. */
const held =
  (runId: string, employmentIds: readonly string[]) =>
  (candidate: HeldLine): boolean => {
    const named = new Set(employmentIds);

    return candidate.runId === runId && named.has(candidate.line.employmentId ?? '');
  };

const removeLines = <TLine extends { readonly finalized: boolean }>(
  lines: TLine[],
  matches: (line: TLine) => boolean,
): void => {
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index];

    if (line === undefined || !matches(line)) continue;
    // The immutability rule, in memory. A finalized line is never removed by a recalculation;
    // the database trigger refuses the same thing (ADR-0066).
    if (line.finalized) throw new ConstraintViolation('payroll_finalized_immutable');
    lines.splice(index, 1);
  }
};

type HeldResult = PayrollResultState & { readonly finalized: boolean };

const removeResults = (tables: Tables, matches: (result: HeldResult) => boolean): void => {
  for (const [id, result] of tables.results) {
    if (!matches(result)) continue;
    if (result.finalized) throw new ConstraintViolation('payroll_finalized_immutable');
    tables.results.delete(id);
  }
};

/** The twin of the repository's `prior` join: the same employee's last paid account (ADR-0096). */
const withPrevious = (tables: Tables, instruction: PaymentInstruction): PaymentInstruction => {
  const earlier = tables.payments
    .filter((other) => {
      const run = tables.runs.get(other.payrollRunId);
      return (
        other.employmentId === instruction.employmentId &&
        other.payrollRunId !== instruction.payrollRunId &&
        other.status === 'prepared' &&
        other.paymentDate <= instruction.paymentDate &&
        run?.finalizedAt !== undefined &&
        run.reversedAt === undefined
      );
    })
    .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate))[0];
  if (earlier === undefined) return { ...instruction, payeeAccountSincePrevious: 'first' };
  const same = earlier.payeeAccountRef === instruction.payeeAccountRef;
  return { ...instruction, payeeAccountSincePrevious: same ? 'same' : 'changed' };
};
