import { Section } from '@munaxa/ui';
import type { ReactNode } from 'react';

import type { ClaimView } from '../../claims/views';
import { Balances, ExtraHours } from '../../leave/balances';
import type { LeaveBalanceView, LeaveTypeView, Paged } from '../../leave/views';
import { apiGet } from '../../shell/api';
import { mePage, valueOf, type MeContext } from '../../shell/me-page';

/** Leave balances and extra hours (owner ask 7 Dec 2026). */
const BalancesPage = async ({ t, language }: MeContext): Promise<ReactNode> => {
  const [balances, types, claims] = await Promise.all([
    apiGet<Paged<LeaveBalanceView>>('/me/leave/balances'),
    apiGet<Paged<LeaveTypeView>>('/me/leave/types'),
    apiGet<readonly ClaimView[]>('/me/leave/claims'),
  ]);

  return (
    <>
      <Section title={t('mine.balances')} description={t('balances.lead')}>
        <Balances
          balances={valueOf(balances)?.items ?? []}
          types={valueOf(types)?.items ?? []}
          t={t}
          language={language}
        />
      </Section>
      {claims.kind === 'forbidden' ? null : (
        <Section title={t('balances.extraHours')}>
          <ExtraHours
            claims={valueOf(claims) ?? []}
            year={new Date().toISOString().slice(0, 4)}
            t={t}
          />
        </Section>
      )}
    </>
  );
};

export default mePage('balances', BalancesPage);
