import type { ReactNode } from 'react';

import type { OwnPayslipLine, PayslipDocumentView } from '@work/payroll';

import { inPayslipOrder } from './deduction-order';
import type { Language, Translate } from './locale';

/** A bilingual name in the reader's language, falling back to the other one. */
const named = (
  name: Readonly<Record<string, string>> | undefined,
  language: Language,
): string | undefined => name?.[language] ?? name?.[language === 'ar' ? 'en' : 'ar'];

/** Puts values into a catalogue sentence's `{name}` places. */
const fill = (text: string, values: Readonly<Record<string, string>>): string =>
  text.replace(/\{(\w+)\}/g, (whole, name: string) => values[name] ?? whole);

/**
 * The payslip as a formal document (owner, 8 Dec 2026), for printing and saving as PDF from the payroll screens.
 * Look "B: formal with totals on top" (owner, 13 Dec 2026): the company logo and name, a strip with total income,
 * total deductions and net salary, the employee's details, one ledger of income and deductions, then net salary.
 *
 * Each line is one plain label and its amount, deductions shown as minus; no calculation text.
 * A detail the API could not give is left out rather than guessed. Colours are fixed (not the theme's)
 * so the printed page looks the same in light and dark mode.
 */

/** A line's label: our words for a code we know, the company's name for its own, else the code. */
export const lineLabel = (
  code: string,
  names: PayslipDocumentView['lineNames'],
  t: Translate,
  language: Language,
): string => {
  const key = `admin.payslipDocument.codes.${code}`;
  const ours = t(key);
  if (ours !== key) return ours;
  return named(names[code], language) ?? code;
};

const NUMBER = 'tabular-nums';

/**
 * A number, date or code kept left to right inside an Arabic line. A `column` figure sits in a
 * right-aligned box, so the decimal points of a column line up in both languages.
 */
const Figure = ({
  children,
  column = false,
}: {
  readonly children: string;
  readonly column?: boolean;
}): ReactNode => (
  <span
    dir="ltr"
    className={
      column
        ? 'inline-block min-w-[7rem] text-right [unicode-bidi:isolate]'
        : '[unicode-bidi:isolate]'
    }
  >
    {children}
  </span>
);

/** Keeps a date or month left to right when it is put into an Arabic sentence. */
const isolated = (text: string): string => `\u2066${text}\u2069`;

interface DocumentProps {
  readonly document: PayslipDocumentView;
  readonly logoSrc: string;
  readonly t: Translate;
  readonly language: Language;
}

const DocumentHead = ({ document, logoSrc, t, language }: DocumentProps): ReactNode => (
  <header className="flex items-end justify-between gap-4 border-b-[3px] border-double border-[#5b1a2b] pb-3">
    <div className="space-y-1">
      {document.hasLogo ? (
        <img src={logoSrc} alt="" className="h-14 w-auto max-w-[14rem] object-contain" />
      ) : null}
      <p className="text-lg font-bold text-[#5b1a2b]">
        {named(document.header.companyName, language) ?? ''}
      </p>
    </div>
    <div className="text-end">
      <h1 className="text-2xl font-bold">{t('admin.payslipDocument.title')}</h1>
      <p className="text-sm text-neutral-600">
        {fill(t('admin.payslipDocument.month'), { month: isolated(document.payslip.periodCode) })}
      </p>
    </div>
  </header>
);

const SummaryBox = ({
  label,
  amount,
  strong = false,
}: {
  readonly label: string;
  readonly amount: string;
  readonly strong?: boolean;
}): ReactNode => (
  <div
    className={
      strong
        ? 'rounded-md border border-[#5b1a2b] bg-[#5b1a2b] px-4 py-3 text-white'
        : 'rounded-md border border-neutral-300 px-4 py-3'
    }
  >
    <p className={strong ? 'text-xs text-white/80' : 'text-xs text-neutral-600'}>{label}</p>
    <p className={`mt-1 text-lg font-bold ${NUMBER}`}>
      <Figure>{amount}</Figure>
    </p>
  </div>
);

/** Total income, total deductions and net salary at a glance, above the details. */
const Summary = ({ document, t }: DocumentProps): ReactNode => {
  const { payslip } = document;
  const withCurrency = (amount: string): string => `${amount} ${payslip.currencyCode}`;
  return (
    <section className="grid grid-cols-3 gap-3">
      <SummaryBox
        label={t('admin.payslipDocument.totalIncome')}
        amount={withCurrency(payslip.gross.amount)}
      />
      <SummaryBox
        label={t('admin.payslipDocument.totalDeductions')}
        amount={withCurrency(`-${payslip.totalDeductions.amount}`)}
      />
      <SummaryBox
        label={t('admin.payslipDocument.net')}
        amount={withCurrency(payslip.net.amount)}
        strong
      />
    </section>
  );
};

/** The employee's details, two label and value pairs a row; a detail with no value is left out. */
const EmployeeDetails = ({ document, t, language }: DocumentProps): ReactNode => {
  const { header, payslip } = document;
  const site = header.remote === true ? t('admin.payslipDocument.remote') : header.workSite;
  const details: readonly (readonly [string, string | undefined])[] = [
    [t('admin.payslipDocument.employeeCode'), header.employmentNumber],
    [t('admin.payslipDocument.employeeName'), named(header.employeeName, language)],
    [t('admin.payslipDocument.department'), named(header.department, language)],
    [t('admin.payslipDocument.position'), named(header.position, language)],
    [t('admin.payslipDocument.site'), site],
    [t('admin.payslipDocument.hireDate'), header.hireDate],
    [t('admin.payslipDocument.salaryMonth'), payslip.periodCode],
    [
      t('admin.payslipDocument.attendedDays'),
      header.attendedDays === undefined ? undefined : String(header.attendedDays),
    ],
  ];
  return (
    <dl className="grid grid-cols-1 gap-x-8 sm:grid-cols-2 print:grid-cols-2">
      {details.map(([label, value]) =>
        value === undefined || value === '' ? null : (
          <div
            key={label}
            className="flex justify-between gap-3 border-b border-neutral-200 py-1.5 text-sm"
          >
            <dt className="text-neutral-500">{label}</dt>
            <dd className="text-end font-semibold">{value}</dd>
          </div>
        ),
      )}
    </dl>
  );
};

const CELL = 'border-b border-neutral-200 px-3 py-1.5';

interface SectionProps {
  readonly title: string;
  readonly lines: readonly OwnPayslipLine[];
  readonly minus: boolean;
  readonly total: { readonly label: string; readonly amount: string };
}

/** One part of the ledger: a heading row, its lines, then its total. */
const LedgerSection = ({
  title,
  lines,
  minus,
  total,
  document,
  t,
  language,
}: SectionProps & DocumentProps): ReactNode => {
  const sign = minus ? '-' : '';
  const amountClass = `${NUMBER} text-end ${minus ? 'text-[#9b2c2c]' : ''}`;
  return (
    <tbody>
      <tr className="bg-[#f6f1f2] text-xs font-bold uppercase tracking-wide text-[#5b1a2b]">
        <th className="px-3 py-2 text-start">{title}</th>
        <th className="w-44 px-3 py-2 text-end font-semibold">
          {fill(t('admin.payslipDocument.amount'), { currency: document.payslip.currencyCode })}
        </th>
      </tr>
      {lines.map((line) => (
        <tr key={line.lineId}>
          <td className={CELL}>{lineLabel(line.code, document.lineNames, t, language)}</td>
          <td className={`${CELL} ${amountClass}`}>
            <Figure column>{`${sign}${line.amount.amount}`}</Figure>
          </td>
        </tr>
      ))}
      <tr className="font-bold">
        <td className="border-t-2 border-neutral-800 px-3 py-2">{total.label}</td>
        <td className={`border-t-2 border-neutral-800 px-3 py-2 ${amountClass}`}>
          <Figure column>{`${sign}${total.amount}`}</Figure>
        </td>
      </tr>
    </tbody>
  );
};

const Ledger = (props: DocumentProps): ReactNode => {
  const { payslip } = props.document;
  const { t } = props;
  return (
    <table className="w-full border-collapse text-sm">
      <LedgerSection
        {...props}
        title={t('admin.payslipDocument.income')}
        lines={payslip.earnings}
        minus={false}
        total={{ label: t('admin.payslipDocument.totalIncome'), amount: payslip.gross.amount }}
      />
      <LedgerSection
        {...props}
        title={t('admin.payslipDocument.deductions')}
        lines={inPayslipOrder(payslip.deductions)}
        minus
        total={{
          label: t('admin.payslipDocument.totalDeductions'),
          amount: payslip.totalDeductions.amount,
        }}
      />
    </table>
  );
};

const NetPay = ({ document, t }: DocumentProps): ReactNode => {
  const { payslip } = document;
  return (
    <section className="flex items-center justify-between gap-4 rounded-md border-2 border-[#5b1a2b] px-4 py-3">
      <div>
        <p className="font-bold">{t('admin.payslipDocument.net')}</p>
        <p className="text-sm text-neutral-600">
          {fill(t('admin.payslipDocument.deposited'), { date: isolated(payslip.paymentDate) })}
        </p>
      </div>
      <p className={`text-2xl font-bold text-[#5b1a2b] ${NUMBER}`}>
        <Figure>{`${payslip.net.amount} ${payslip.currencyCode}`}</Figure>
      </p>
    </section>
  );
};

export const PayslipDocument = (props: DocumentProps): ReactNode => {
  const { header, payslip } = props.document;
  const reference = [header.employmentNumber, payslip.periodCode].filter(Boolean).join(' · ');
  return (
    <article className="mx-auto max-w-3xl space-y-5 rounded-md border border-neutral-300 bg-white p-7 text-neutral-900 shadow-sm [print-color-adjust:exact] print:border-0 print:p-0 print:shadow-none">
      <DocumentHead {...props} />
      <Summary {...props} />
      <EmployeeDetails {...props} />
      <Ledger {...props} />
      <NetPay {...props} />
      <footer className="flex justify-between gap-4 border-t border-neutral-200 pt-2 text-xs text-neutral-500">
        <span>{props.t('admin.payslipDocument.footer')}</span>
        <span className={NUMBER}>
          <Figure>{reference}</Figure>
        </span>
      </footer>
    </article>
  );
};
