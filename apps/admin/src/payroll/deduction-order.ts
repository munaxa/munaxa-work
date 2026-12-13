/**
 * The order deductions are shown on the payslip (owner, 13 Dec 2026): social security first,
 * then income tax, national contribution and the provident fund, then every other deduction
 * in the order payroll wrote it. Sorting is stable, so lines with the same code keep their order.
 */
const STATUTORY_FIRST: readonly string[] = [
  'jo-ssc-employee',
  'jo-income-tax',
  'jo-eos-income-tax',
  'jo-national-contribution',
  'provident-fund',
];

const rank = (code: string): number => {
  const at = STATUTORY_FIRST.indexOf(code);
  return at === -1 ? STATUTORY_FIRST.length : at;
};

export const inPayslipOrder = <Line extends { readonly code: string }>(
  lines: readonly Line[],
): readonly Line[] =>
  lines
    .map((line, index) => ({ line, index }))
    .sort((a, b) => rank(a.line.code) - rank(b.line.code) || a.index - b.index)
    .map(({ line }) => line);
