import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { recalculateLeaveBalances } from '../../../leave/actions';
import { loadLeaveRegister } from '../../../leave/api';
import { BalanceControls, balanceApiQuery, balanceQueryOf } from '../../../leave/balance-controls';
import { namesOf } from '../../../leave/frame';
import { leaveTranslator } from '../../../leave/locale';
import { AccrualRunsSection } from '../../../leave/configuration';
import { todayIn } from '../../../leave/exact';
import { LeaveShell, LeaveTop, loadLeaveTiles } from '../../../leave/leave-frame';
import { BalancesSection, ReconciliationSection } from '../../../leave/register';
import { completeJobs, employmentIdsIn, jobLookup, jobPeople } from '../../../shell/choices';
import { InlineAction } from '../../../shell/form-kit';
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
/** Nothing else runs Leave's recalculation; offered only when some balances wait for it. */
const Recalculate = ({
  label,
  language,
}: {
  readonly label: string;
  readonly language: string;
}): ReactNode => (
  <InlineAction
    action={recalculateLeaveBalances}
    back={`/leave/balances?lang=${language}`}
    fields={{}}
    label={label}
    variant="default"
  />
);

const LeaveBalancesPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const parameters = await searchParams;
  const context = await pageContext('/leave/balances', searchParams);
  const query = balanceQueryOf(parameters);
  const { language, profile } = context;
  const t = leaveTranslator(language);
  const [register, listed] = await Promise.all([
    loadLeaveRegister(balanceApiQuery(query)),
    jobPeople(language).then(jobLookup),
  ]);
  // Names for every job on the page, also those the list missed (owner test, 13 Dec 2026).
  const people = await completeJobs(listed, employmentIdsIn(register), language);
  const stale = register.dashboard?.balancesAwaitingRecalculation ?? 0;
  const today = todayIn(new Date());
  const counts = await loadLeaveTiles(today);
  const names = namesOf(register.types, language);

  return (
    <LeaveShell language={language}>
      <LeaveTop
        {...{ language, profile, counts, today }}
        current="balances"
        flash={context.flash}
        {...(holds(profile, 'leave.manage') && stale > 0
          ? {
              actions: (
                <Recalculate
                  label={t('admin.leaveSetup.recalculateBalances')}
                  language={language}
                />
              ),
            }
          : {})}
      />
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
      <ReconciliationSection
        t={t}
        language={language}
        people={people}
        typeNames={names}
        reconciliation={register.reconciliation}
      />
      <AccrualRunsSection t={t} language={language} runs={register.accrualRuns} typeNames={names} />
    </LeaveShell>
  );
};

export default LeaveBalancesPage;
