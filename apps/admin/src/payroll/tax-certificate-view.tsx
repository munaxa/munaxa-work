import type { ReactNode } from 'react';
import { Button } from '@munaxa/ui';

import { fromMinor } from '../reports/cells';
import { SelectInput } from '../shell/form-kit';
import type { Translate } from '../shell/locale';
import { PrintButton } from '../shell/print-button';
import type { CertificateFigures, TaxCertificate } from './tax-certificate';

/**
 * The yearly salaries and tax certificate as a printable page (payroll item B4). Everything inside
 * `data-printable` is the document; the year picker and the print button are left out of the
 * printout.
 */

const cell = 'border border-border px-3 py-2 text-start align-top';
const amount = 'border border-border px-3 py-2 text-end tabular-nums';

const money = (minor: bigint, exponent: number): string => fromMinor(minor, exponent) ?? '0';

const FigureCells = ({ figures }: { readonly figures: CertificateFigures }): ReactNode => (
  <>
    <td className={amount}>{money(figures.gross, figures.exponent)}</td>
    <td className={amount}>{money(figures.socialSecurity, figures.exponent)}</td>
    <td className={amount}>{money(figures.incomeTax, figures.exponent)}</td>
    <td className={amount}>{money(figures.nationalContribution, figures.exponent)}</td>
  </>
);

const FigureHeads = ({ t }: { readonly t: Translate }): ReactNode => (
  <>
    <th className={cell}>{t('admin.taxCertificate.gross')}</th>
    <th className={cell}>{t('admin.taxCertificate.socialSecurity')}</th>
    <th className={cell}>{t('admin.taxCertificate.incomeTax')}</th>
    <th className={cell}>{t('admin.taxCertificate.nationalContribution')}</th>
  </>
);

export const YearPicker = ({
  t,
  years,
  year,
  language,
}: {
  readonly t: Translate;
  readonly years: readonly number[];
  readonly year: number;
  readonly language: string;
}): ReactNode => (
  <form method="get" className="flex items-end gap-3" data-print-hide>
    <input type="hidden" name="lang" value={language} />
    <SelectInput
      name="year"
      label={t('admin.taxCertificate.year')}
      choices={years.map((y) => ({ value: String(y), label: String(y) }))}
      defaultValue={String(year)}
    />
    <Button type="submit" variant="outline" size="sm">
      {t('admin.taxCertificate.show')}
    </Button>
    <PrintButton label={t('admin.taxCertificate.print')} />
  </form>
);

export interface CertificateDocumentProps {
  readonly t: Translate;
  readonly company: string | undefined;
  readonly employee: string;
  readonly number: string;
  readonly year: number;
  readonly certificate: TaxCertificate;
  readonly issuedOn: string;
  readonly cut: boolean;
}

const Totals = ({ t, certificate }: Pick<CertificateDocumentProps, 't' | 'certificate'>) => (
  <table className="w-full border-collapse text-sm">
    <thead>
      <tr>
        <th className={cell}>{t('admin.taxCertificate.currency')}</th>
        <FigureHeads t={t} />
      </tr>
    </thead>
    <tbody>
      {certificate.totals.map((total) => (
        <tr key={total.currencyCode}>
          <td className={cell}>{total.currencyCode}</td>
          <FigureCells figures={total} />
        </tr>
      ))}
    </tbody>
  </table>
);

const Months = ({ t, certificate }: Pick<CertificateDocumentProps, 't' | 'certificate'>) => (
  <table className="w-full border-collapse text-sm">
    <thead>
      <tr>
        <th className={cell}>{t('admin.taxCertificate.month')}</th>
        <th className={cell}>{t('admin.taxCertificate.currency')}</th>
        <FigureHeads t={t} />
      </tr>
    </thead>
    <tbody>
      {certificate.months.map((month) => (
        <tr key={`${month.month}|${month.currencyCode}`}>
          <td className={cell}>{month.month}</td>
          <td className={cell}>{month.currencyCode}</td>
          <FigureCells figures={month} />
        </tr>
      ))}
    </tbody>
  </table>
);

export const CertificateDocument = (props: CertificateDocumentProps): ReactNode => {
  const { t, certificate } = props;
  return (
    <article data-printable className="flex flex-col gap-5 bg-background p-2">
      <header className="flex flex-col gap-1">
        <h2 className="text-xl font-semibold">{t('admin.taxCertificate.documentTitle')}</h2>
        {props.company === undefined ? null : <p className="font-medium">{props.company}</p>}
        <p>
          {t('admin.taxCertificate.employee')}: {props.employee} ({props.number})
        </p>
        <p>
          {t('admin.taxCertificate.taxYear')}: {props.year}
        </p>
      </header>
      {certificate.totals.length === 0 ? (
        <p>{t('admin.taxCertificate.nothingPaid')}</p>
      ) : (
        <>
          <Totals t={t} certificate={certificate} />
          <h3 className="font-semibold">{t('admin.taxCertificate.byMonth')}</h3>
          <Months t={t} certificate={certificate} />
        </>
      )}
      <p className="text-xs text-muted-foreground">{t('admin.taxCertificate.basis')}</p>
      {props.cut ? <p className="text-xs">{t('admin.taxCertificate.cut')}</p> : null}
      <footer className="mt-6 grid grid-cols-2 gap-8 text-sm">
        <p>
          {t('admin.taxCertificate.issuedOn')}: {props.issuedOn}
        </p>
        <p>{t('admin.taxCertificate.signature')}: ____________________</p>
      </footer>
    </article>
  );
};
