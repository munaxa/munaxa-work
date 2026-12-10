import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Page, PageHeader } from '@munaxa/ui';

import { recalculateLeaveBalances } from '../../../leave/actions';
import { loadLeaveRegister } from '../../../leave/api';
import { BalanceControls, balanceApiQuery, balanceQueryOf } from '../../../leave/balance-controls';
import { namesOf } from '../../../leave/frame';
import { directionOf, leaveTranslator } from '../../../leave/locale';
import { BalancesSection } from '../../../leave/register';
import { jobLookup, jobPeople } from '../../../shell/choices';
import { FlashBanner, InlineAction } from '../../../shell/form-kit';
import { pageContext } from '../../../shell/page-context';
import { holds } from '../../../shell/session-profile';

export const metadata: Metadata = { title: 'Leave balances' };

interface PageProps {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * Everyone's leave balances on a page of their own.
 *
 * The menu's "Balances" used to point at a section further down the Leave page, so from that page
 * the click seemed to do nothing (owner test 10 Dec 2026). The same section, the same reads and the
 * same recalculate button the Leave page offers, here alone.
 */
const LeaveBalancesPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const parameters = await searchParams;
  const context = await pageContext('/leave/balances', searchParams);
  const query = balanceQueryOf(parameters);
  const { language, profile } = context;
  const t = leaveTranslator(language);
  const [register, people] = await Promise.all([
    loadLeaveRegister(balanceApiQuery(query)),
    jobPeople(language).then(jobLookup),
  ]);
  const stale = register.dashboard?.balancesAwaitingRecalculation ?? 0;
  const names = namesOf(register.types, language);

  return (
    <div dir={directionOf(language)} lang={language}>
      <Page width="wide">
        <p className="text-sm">
          <a className="underline underline-offset-4" href={`/leave?lang=${language}`}>
            {t('leave.label.leave')}
          </a>
        </p>
        <PageHeader title={t('leave.label.balances')} />
        <FlashBanner flash={context.flash} language={language} />
        {holds(profile, 'leave.manage') && stale > 0 ? (
          <div>
            <InlineAction
              action={recalculateLeaveBalances}
              back={`/leave/balances?lang=${language}`}
              fields={{}}
              label={t('admin.leaveSetup.recalculateBalances')}
              variant="default"
            />
          </div>
        ) : null}
        <BalancesSection
          t={t}
          language={language}
          balances={register.balances}
          names={names}
          people={people}
          controls={
            <BalanceControls
              t={t}
              language={language}
              query={query}
              total={register.balances?.total ?? 0}
              types={names}
              jobs={people}
            />
          }
        />
      </Page>
    </div>
  );
};

export default LeaveBalancesPage;
