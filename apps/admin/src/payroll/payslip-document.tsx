import type { ReactNode } from 'react';

import type { OwnPayslipLine, PayslipDocumentView } from '@work/payroll';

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
 * The payslip as a formal document (owner, 8 Dec 2026), for printing and saving as PDF from the payroll screens:
 * the company logo and name, the employee's details, then income, deductions and net salary.
 *
 * Each line is one plain label and its amount, deductions shown as minus; no calculation text.
 * A detail the API could not give is left out rather than guessed.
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

const Detail = ({
  label,
  value,
}: {
  readonly label: string;
  readonly value: string | undefined;
}): ReactNode =>
  value === undefined || value === '' ? null : (
    <div className="flex justify-between gap-3 border-b border-neutral-200 py-1.5 text-sm">
      <dt className="text-neutral-600">{label}</dt>
      <dd className="text-end font-medium">{value}</dd>
    </div>
  );

const LineTable = ({
  title,
  lines,
  minus,
  total,
  document,
  t,
  language,
}: {
  readonly title: string;
  readonly lines: readonly OwnPayslipLine[];
  readonly minus: boolean;
  readonly total: { readonly label: string; readonly amount: string };
  readonly document: PayslipDocumentView;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  return (
    <table className="w-full border-collapse text-sm">
      <thead>
        <tr className="bg-neutral-100">
          <th className="border border-neutral-300 px-3 py-2 text-start">{title}</th>
          <th className="w-40 border border-neutral-300 px-3 py-2 text-end">
            {fill(t('admin.payslipDocument.amount'), { currency: document.payslip.currencyCode })}
          </th>
        </tr>
      </thead>
      <tbody>
        {lines.map((line) => (
          <tr key={line.lineId}>
            <td className="border border-neutral-300 px-3 py-1.5">
              {lineLabel(line.code, document.lineNames, t, language)}
            </td>
            <td className="border border-neutral-300 px-3 py-1.5 text-end tabular-nums" dir="ltr">
              {`${minus ? '-' : ''}${line.amount.amount}`}
            </td>
          </tr>
        ))}
        <tr className="font-semibold">
          <td className="border border-neutral-300 px-3 py-1.5">{total.label}</td>
          <td className="border border-neutral-300 px-3 py-1.5 text-end tabular-nums" dir="ltr">
            {`${minus ? '-' : ''}${total.amount}`}
          </td>
        </tr>
      </tbody>
    </table>
  );
};

const DocumentHead = ({ document, logoSrc, t, language }: DocumentProps): ReactNode => (
  <header className="flex items-start justify-between gap-4 border-b-2 border-neutral-800 pb-4">
    <div className="space-y-1">
      {document.hasLogo ? (
        <img src={logoSrc} alt="" className="h-14 w-auto max-w-[14rem] object-contain" />
      ) : null}
      <p className="text-lg font-semibold">{named(document.header.companyName, language) ?? ''}</p>
    </div>
    <div className="text-end">
      <h1 className="text-xl font-bold">{t('admin.payslipDocument.title')}</h1>
      <p className="text-sm text-neutral-600">
        {fill(t('admin.payslipDocument.month'), { month: document.payslip.periodCode })}
      </p>
    </div>
  </header>
);

const EmployeeDetails = ({ document, t, language }: DocumentProps): ReactNode => {
  const { header, payslip } = document;
  const site = header.remote === true ? t('admin.payslipDocument.remote') : header.workSite;
  return (
    <dl className="grid grid-cols-1 gap-x-8 sm:grid-cols-2 print:grid-cols-2">
      <Detail label={t('admin.payslipDocument.employeeCode')} value={header.employmentNumber} />
      <Detail
        label={t('admin.payslipDocument.employeeName')}
        value={named(header.employeeName, language)}
      />
      <Detail
        label={t('admin.payslipDocument.department')}
        value={named(header.department, language)}
      />
      <Detail
        label={t('admin.payslipDocument.position')}
        value={named(header.position, language)}
      />
      <Detail label={t('admin.payslipDocument.site')} value={site} />
      <Detail label={t('admin.payslipDocument.hireDate')} value={header.hireDate} />
      <Detail label={t('admin.payslipDocument.salaryMonth')} value={payslip.periodCode} />
      <Detail
        label={t('admin.payslipDocument.attendedDays')}
        value={header.attendedDays === undefined ? undefined : String(header.attendedDays)}
      />
    </dl>
  );
};

const NetPay = ({ document, t }: DocumentProps): ReactNode => {
  const { payslip } = document;
  return (
    <section className="flex items-center justify-between rounded-md border-2 border-neutral-800 px-4 py-3">
      <div>
        <p className="font-semibold">{t('admin.payslipDocument.net')}</p>
        <p className="text-sm text-neutral-600">
          {fill(t('admin.payslipDocument.deposited'), { date: payslip.paymentDate })}
        </p>
      </div>
      <p className="text-xl font-bold tabular-nums" dir="ltr">
        {`${payslip.net.amount} ${payslip.currencyCode}`}
      </p>
    </section>
  );
};

interface DocumentProps {
  readonly document: PayslipDocumentView;
  readonly logoSrc: string;
  readonly t: Translate;
  readonly language: Language;
}

export const PayslipDocument = (props: DocumentProps): ReactNode => {
  const { document, t, language } = props;
  const { payslip } = document;
  return (
    <article className="mx-auto max-w-3xl space-y-5 rounded-md border border-neutral-300 bg-white p-6 text-neutral-900 shadow-sm print:border-0 print:p-0 print:shadow-none">
      <DocumentHead {...props} />
      <EmployeeDetails {...props} />
      <LineTable
        title={t('admin.payslipDocument.income')}
        lines={payslip.earnings}
        minus={false}
        total={{ label: t('admin.payslipDocument.totalIncome'), amount: payslip.gross.amount }}
        document={document}
        t={t}
        language={language}
      />
      <LineTable
        title={t('admin.payslipDocument.deductions')}
        lines={payslip.deductions}
        minus
        total={{
          label: t('admin.payslipDocument.totalDeductions'),
          amount: payslip.totalDeductions.amount,
        }}
        document={document}
        t={t}
        language={language}
      />
      <NetPay {...props} />
      <footer className="text-xs text-neutral-500">{t('admin.payslipDocument.footer')}</footer>
    </article>
  );
};
