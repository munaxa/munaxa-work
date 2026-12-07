import { Section } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { Payslips } from '../../payroll/payslips';
import type { OwnPayslipSummary } from '../../payroll/views';
import { apiGet } from '../../shell/api';
import { mePage, type MeContext } from '../../shell/me-page';

/** The reader's finalized payslips. A role without `payroll.read-own` is told so, not shown an error. */
const PayPage = async ({ t, language }: MeContext): Promise<ReactNode> => {
  const payslips = await apiGet<{ readonly items: readonly OwnPayslipSummary[] }>(
    '/me/payroll/payslips',
  );

  return (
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
  );
};

export default mePage('pay', PayPage);
