'use client';

import { useActionState, type ReactNode } from 'react';

import {
  importSalaryRows,
  previewSalaryImport,
  type SalaryImportState,
} from './salary-import-actions';
import type { SalaryRow } from './salary-import-rows';

/**
 * "Import salaries" (owner test 20 Dec 2026): pick the filled template, "Check the file" lists the
 * rows that are fine (with names) and the ones that are not (row and why), then "Import" loads the
 * fine ones. The words come from the server page, already in the reader's language.
 */

export type ImportWords = Readonly<Record<string, string>>;

const IDLE: SalaryImportState = { kind: 'idle' };

const BUTTON =
  'inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50';

const say = (words: ImportWords, key: string, values: Record<string, number> = {}): string =>
  Object.entries(values).reduce(
    (text, [name, value]) => text.replace(`{${name}}`, String(value)),
    words[key] ?? key,
  );

const RowsTable = ({
  words,
  rows,
}: {
  readonly words: ImportWords;
  readonly rows: readonly SalaryRow[];
}): ReactNode => (
  <div className="overflow-x-auto rounded-xl border border-border">
    <table className="w-full min-w-[36rem] border-collapse text-sm">
      <thead className="bg-muted/60 text-xs font-semibold text-muted-foreground uppercase">
        <tr>
          {['row', 'employee', 'payItem', 'amount', 'startsOn'].map((column) => (
            <th key={column} scope="col" className="px-3 py-2 text-start">
              {say(words, `column.${column}`)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.row} className="border-t border-border">
            <td className="px-3 py-2">{row.row}</td>
            <td className="px-3 py-2">{row.who}</td>
            <td className="px-3 py-2">{row.item}</td>
            <td className="px-3 py-2" dir="ltr">
              {row.amount}
            </td>
            <td className="px-3 py-2" dir="ltr">
              {row.effectiveFrom}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const Preview = ({
  words,
  language,
  state,
}: {
  readonly words: ImportWords;
  readonly language: string;
  readonly state: Extract<SalaryImportState, { kind: 'preview' }>;
}): ReactNode => {
  const [result, send, sending] = useActionState(importSalaryRows, IDLE);
  if (result.kind === 'done') {
    const { created, skipped, failed } = result;
    return <p role="status">{say(words, 'done', { created, skipped, failed })}</p>;
  }
  const payload = JSON.stringify(
    state.rows.map(({ employmentId, componentId, amountMinor, effectiveFrom }) => ({
      employmentId,
      componentId,
      amountMinor,
      effectiveFrom,
    })),
  );
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-semibold">
        {say(words, 'checked', { ok: state.rows.length, problems: state.problems.length })}
      </p>
      {state.problems.length === 0 ? null : (
        <ul className="list-inside list-disc text-sm text-destructive">
          {state.problems.map((problem) => (
            <li key={problem.row}>
              {say(words, 'rowProblem', { row: problem.row })}{' '}
              {say(words, `problem.${problem.problem}`)}
            </li>
          ))}
        </ul>
      )}
      {state.rows.length === 0 ? null : <RowsTable words={words} rows={state.rows} />}
      {result.kind === 'refused' ? (
        <p role="alert" className="text-sm text-destructive">
          {say(words, `refused.${result.problem}`)}
        </p>
      ) : null}
      {state.rows.length === 0 ? null : (
        <form action={send}>
          <input type="hidden" name="lang" value={language} />
          <input type="hidden" name="rows" value={payload} />
          <button type="submit" className={BUTTON} disabled={sending}>
            {say(words, 'importRows', { count: state.rows.length })}
          </button>
        </form>
      )}
    </div>
  );
};

export const SalaryImport = ({
  words,
  language,
}: {
  readonly words: ImportWords;
  readonly language: string;
}): ReactNode => {
  const [state, check, checking] = useActionState(previewSalaryImport, IDLE);
  return (
    <section className="work-panel flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold">{say(words, 'title')}</h2>
          <p className="text-sm text-muted-foreground">{say(words, 'lead')}</p>
        </div>
        <a
          href={`/compensation/template?lang=${language}`}
          className="text-sm font-semibold text-primary underline underline-offset-4"
        >
          {say(words, 'download')}
        </a>
      </div>
      <form action={check} className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="lang" value={language} />
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">{say(words, 'file')}</span>
          <input name="file" type="file" accept=".xlsx,.csv" required className="text-sm" />
        </label>
        <button type="submit" className={BUTTON} disabled={checking}>
          {say(words, 'check')}
        </button>
      </form>
      {state.kind === 'refused' ? (
        <p role="alert" className="text-sm text-destructive">
          {say(words, `refused.${state.problem}`)}
        </p>
      ) : null}
      {state.kind === 'preview' ? (
        <Preview
          key={`${String(state.rows.length)}-${String(state.problems.length)}`}
          words={words}
          language={language}
          state={state}
        />
      ) : null}
    </section>
  );
};
