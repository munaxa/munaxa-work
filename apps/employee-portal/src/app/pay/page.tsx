import { Section } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { Loans, type OwnLoan } from '../../payroll/loans';
import { Payslips } from '../../payroll/payslips';
import type { OwnPayslipSummary } from '../../payroll/views';
import { apiGet } from '../../shell/api';
import { mePage, type MeContext } from '../../shell/me-page';

/**
 * The reader's finalized payslips, and their loans and advances with what is left to repay. A role
 * without the permission is told so, not shown an error; loans are left out when not offered.
 */
const PayPage = async ({ t, language }: MeContext): Promise<ReactNode> => {
  const [payslips, loans] = await Promise.all([
    apiGet<{ readonly items: readonly OwnPayslipSummary[] }>('/me/payroll/payslips'),
    apiGet<{ readonly items: readonly OwnLoan[] }>('/me/loans'),
  ]);

  return (
    <>
      <Section title={t('payslips.heading')} description={t('pay.lead')}>
        {payslips.kind === 'forbidden' ? (
          <p className="text-sm text-muted-foreground">{t('pay.notOffered')}</p>
        ) : (
          <Payslips
            payslips={payslips.kind === 'ok' ? payslips.value.items : []}
            t={t}
            language={language}
          />
        )}
      </Section>
      {loans.kind === 'ok' && loans.value.items.length > 0 ? (
        <Section title={t('loans.heading')} description={t('loans.lead')}>
          <Loans loans={loans.value.items} t={t} language={language} />
        </Section>
      ) : null}
    </>
  );
};

export default mePage('pay', PayPage);
