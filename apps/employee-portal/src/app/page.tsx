import type { ReactNode } from 'react';

import type { OwnAttendance } from '../attendance/views';
import type { ClaimView } from '../claims/views';
import { AttendanceToday } from '../home/attendance-today';
import { LatestAnnouncements, LatestRequests, QuickActions } from '../home/dashboard';
import type { MyAnnouncement } from '../home/figures';
import { LeaveCalendar } from '../home/leave-calendar';
import { LeaveRing } from '../home/leave-ring';
import { StatTiles } from '../home/stat-tiles';
import { initialsOf } from '../shell/initials';
import type { LeaveBalanceView, LeaveRequestView, LeaveTypeView, Paged } from '../leave/views';
import type { OwnPayslipSummary } from '../payroll/views';
import type { OwnProfile } from '../profile/views';
import { apiGet, type ApiOutcome } from '../shell/api';
import { named } from '../shell/locale';
import { mePage, single, valueOf, type MeContext } from '../shell/me-page';
import { PageBanner } from '../shell/page-parts';

const itemsOf = <TItem,>(outcome: ApiOutcome<Paged<TItem>>): readonly TItem[] =>
  valueOf(outcome)?.items ?? [];

/** The home page's reads, at once; a read that fails leaves its card empty. */
const readHome = async () => {
  const [own, balances, types, requests, claims, attendance, payslips, announcements] =
    await Promise.all([
      apiGet<OwnProfile>('/me/profile'),
      apiGet<Paged<LeaveBalanceView>>('/me/leave/balances'),
      apiGet<Paged<LeaveTypeView>>('/me/leave/types'),
      apiGet<Paged<LeaveRequestView>>('/me/leave/requests?size=50'),
      apiGet<readonly ClaimView[]>('/me/leave/claims'),
      apiGet<OwnAttendance>('/me/attendance'),
      apiGet<{ readonly items: readonly OwnPayslipSummary[] }>('/me/payroll/payslips'),
      apiGet<{ readonly items: readonly MyAnnouncement[] }>('/me/announcements'),
    ]);

  return {
    personNumber: valueOf(own)?.personNumber,
    types: itemsOf(types),
    requests: itemsOf(requests),
    balances: itemsOf(balances),
    claims: valueOf(claims) ?? [],
    attendance: valueOf(attendance),
    payslip: valueOf(payslips)?.items[0],
    announcements: valueOf(announcements)?.items,
  };
};

/** Who the reader is: initials, name, employee and person numbers, and their manager. */
const WelcomeBanner = ({
  profile,
  personNumber,
  t,
  language,
}: {
  readonly profile: MeContext['profile'];
  readonly personNumber: string | undefined;
  readonly t: MeContext['t'];
  readonly language: MeContext['language'];
}): ReactNode => {
  const name = named(profile.employment?.name, language);
  const managerName = named(profile.manager?.name, language);
  const facts = [
    profile.employment?.employmentNumber,
    personNumber === undefined ? undefined : t('ui.home.person', { number: personNumber }),
    managerName === undefined ? undefined : t('ui.home.manager', { name: managerName }),
  ].filter((fact): fact is string => fact !== undefined);

  return (
    <PageBanner
      title={name ?? t('portal.greetingAnonymous')}
      badge={initialsOf(name)}
      lead={
        <p className="flex flex-wrap gap-x-3 gap-y-1">
          {facts.map((fact, index) => (
            <span key={fact} className="flex gap-3">
              {index === 0 ? null : <span aria-hidden="true">|</span>}
              <span>{fact}</span>
            </span>
          ))}
        </p>
      }
    >
      <p className="text-sm opacity-90">{t('ui.home.welcome')}</p>
    </PageBanner>
  );
};

/**
 * The employee's home (owner mockups, 10 Dec 2026): who they are in the banner, the four numbers
 * they check most, what they do most, their leave, today's clock-ins, their latest requests, a
 * month of their leave and the newest announcements. Every other page is one tap away.
 */
const Home = async ({ profile, t, language, parameters }: MeContext): Promise<ReactNode> => {
  const home = await readHome();
  const nowMs = Date.now();
  const today =
    home.attendance?.today ?? new Date(nowMs + 3 * 3_600_000).toISOString().slice(0, 10);

  return (
    <>
      <WelcomeBanner profile={profile} personNumber={home.personNumber} t={t} language={language} />
      <StatTiles
        balances={home.balances}
        types={home.types}
        requests={home.requests}
        claims={home.claims}
        attendance={home.attendance}
        payslip={home.payslip}
        nowMs={nowMs}
        t={t}
        language={language}
      />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        <QuickActions t={t} language={language} />
        <LeaveRing balances={home.balances} types={home.types} t={t} language={language} />
        <AttendanceToday attendance={home.attendance} nowMs={nowMs} t={t} language={language} />
        <LatestRequests requests={home.requests} types={home.types} t={t} language={language} />
        <LeaveCalendar
          requests={home.requests}
          month={single(parameters['cal'])}
          today={today}
          t={t}
          language={language}
        />
        <LatestAnnouncements items={home.announcements} t={t} language={language} />
      </div>
    </>
  );
};

export default mePage('home', Home);
