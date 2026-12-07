import { Section } from '@munaxa/ui';
import type { ReactNode } from 'react';

import type { OwnAttendance } from '../attendance/views';
import { QuickActions, StatTiles } from '../home/dashboard';
import { PeopleCards } from '../home/people-cards';
import { RecentRequests } from '../leave/requests';
import type { LeaveBalanceView, LeaveRequestView, LeaveTypeView, Paged } from '../leave/views';
import type { OwnPayslipSummary } from '../payroll/views';
import type { OwnProfile } from '../profile/views';
import { apiGet } from '../shell/api';
import { mePage, valueOf, type MeContext } from '../shell/me-page';

/**
 * The employee's home, a dashboard (owner ask 7 Dec 2026): who they are and who their manager is,
 * the four numbers they check most, the things they do most, and their latest requests. Every
 * other page is one tap away in the menu.
 */
const Home = async ({ profile, t, language }: MeContext): Promise<ReactNode> => {
  const [own, balances, types, requests, attendance, payslips] = await Promise.all([
    apiGet<OwnProfile>('/me/profile'),
    apiGet<Paged<LeaveBalanceView>>('/me/leave/balances'),
    apiGet<Paged<LeaveTypeView>>('/me/leave/types'),
    apiGet<Paged<LeaveRequestView>>('/me/leave/requests?size=50'),
    apiGet<OwnAttendance>('/me/attendance'),
    apiGet<{ readonly items: readonly OwnPayslipSummary[] }>('/me/payroll/payslips'),
  ]);
  const typeList = valueOf(types)?.items ?? [];
  const requestList = valueOf(requests)?.items ?? [];

  return (
    <>
      <PeopleCards profile={profile} own={valueOf(own)} t={t} language={language} />
      <StatTiles
        balances={valueOf(balances)?.items ?? []}
        types={typeList}
        requests={requestList}
        attendance={valueOf(attendance)}
        payslip={valueOf(payslips)?.items[0]}
        t={t}
        language={language}
      />
      <QuickActions t={t} language={language} />
      <Section title={t('home.latestRequests')}>
        <RecentRequests requests={requestList} types={typeList} t={t} language={language} />
      </Section>
    </>
  );
};

export default mePage('home', Home);
