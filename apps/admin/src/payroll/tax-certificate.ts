import {
  isEmployeeSocialSecurity,
  isIncomeTax,
  isNationalContribution,
  monthOf,
  sumLines,
  type PaidResult,
} from '../reports/pay-history';

/**
 * One employee's salaries and the tax withheld from them over a year (payroll item B4).
 *
 * Income Tax Instructions No. 2 of 2019, Article 6(ج): at the end of each year, or when the job
 * ends, the employer gives the employee who asks a certificate of the total salaries and the tax
 * withheld. The law refers to an approved form, which could not be read for this build; this
 * statement carries the same figures and says it is not that form. Finalized runs only, per
 * currency (a dinar and a dollar never add up), with the month-by-month figures beneath.
 */

export interface CertificateFigures {
  readonly currencyCode: string;
  readonly exponent: number;
  readonly gross: bigint;
  readonly socialSecurity: bigint;
  readonly incomeTax: bigint;
  readonly nationalContribution: bigint;
}

export interface CertificateMonth extends CertificateFigures {
  readonly month: string;
}

export interface TaxCertificate {
  readonly totals: readonly CertificateFigures[];
  readonly months: readonly CertificateMonth[];
}

const figuresOf = (paid: PaidResult): CertificateFigures => ({
  currencyCode: paid.result.currencyCode,
  exponent: paid.result.currencyExponent,
  gross: BigInt(paid.result.gross.amountMinor),
  socialSecurity: sumLines(paid.deductions, isEmployeeSocialSecurity),
  incomeTax: sumLines(paid.deductions, isIncomeTax),
  nationalContribution: sumLines(paid.deductions, isNationalContribution),
});

const added = <T extends CertificateFigures>(before: T, more: CertificateFigures): T => ({
  ...before,
  gross: before.gross + more.gross,
  socialSecurity: before.socialSecurity + more.socialSecurity,
  incomeTax: before.incomeTax + more.incomeTax,
  nationalContribution: before.nationalContribution + more.nationalContribution,
});

/** Adds up one employment's finalized results by month and by currency. */
export const certificateOf = (
  paid: readonly PaidResult[],
  employmentId: string,
): TaxCertificate => {
  const months = new Map<string, CertificateMonth>();
  const totals = new Map<string, CertificateFigures>();
  for (const one of paid) {
    if (one.result.employmentId !== employmentId) continue;
    const figures = figuresOf(one);
    const month = monthOf(one.period);
    const key = `${month}|${figures.currencyCode}`;
    const seen = months.get(key);
    months.set(key, seen === undefined ? { ...figures, month } : added(seen, figures));
    const total = totals.get(figures.currencyCode);
    totals.set(figures.currencyCode, total === undefined ? figures : added(total, figures));
  }
  return {
    totals: [...totals.values()].sort((a, b) => a.currencyCode.localeCompare(b.currencyCode)),
    months: [...months.values()].sort(
      (a, b) => a.month.localeCompare(b.month) || a.currencyCode.localeCompare(b.currencyCode),
    ),
  };
};

/** The years a certificate can be asked for: this one and the five before it. */
export const certificateYears = (today: string): readonly number[] => {
  const year = Number(today.slice(0, 4));
  return Array.from({ length: 6 }, (_, index) => year - index);
};
