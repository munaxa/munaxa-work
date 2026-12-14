import { Suspense, type ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { Card } from '@munaxa/ui';

import { navigationFor } from '../shell/navigation';
import { apiRead } from '../shell/api-request';
import { AccessState } from '../shell/access-state';
import { pageContext, type SearchParameters } from '../shell/page-context';
import { isSignedIn } from '../shell/platform-session';
import { holds, nameIn, type SessionProfile } from '../shell/session-profile';
import type { Language, Translate } from '../shell/locale';
import { todayIn } from '../attendance/exact';
import { Decisions, loadHome, summaryText, type HomeData } from '../home/sections';
import { dayInWords } from '../home/overview';
import { HomeButtons, HomeFigures, PayrollPanel, WeekPanels, partOfDay } from '../home/home-board';
import { loadHomeMore, type HomeMore } from '../home/home-more';
import { QuickActions } from '../home/quick-actions';
import { PageHeading } from '../shell/page-tabs';
import { UiIcon } from '../shell/ui-icons';
import { TodayCard } from '../home/today';

/**
 * The portal's home: a greeting, the first steps a new company takes, and the screens this person
 * can open.
 *
 * A new customer arrived here to eighteen links and nowhere to start (C-2). The "Get started" card
 * lists the set-up steps in the order they depend on each other, and only the ones this person's
 * role can do; the screens below are the same list the menu shows, filtered the same way (H-3).
 * Hiding is a courtesy: every screen still asks the API, which is the only check.
 *
 * **A signed-out reader gets the sign-in state instead of the index.**
 */

interface Step {
  readonly key: string;
  readonly href: string;
  readonly permission: string;
}

/** The order a company is set up in: structure, people, jobs, leave. */
const START: readonly Step[] = [
  { key: 'organization', href: '/organization/setup', permission: 'organization.unit.manage' },
  { key: 'people', href: '/people/new', permission: 'people.person.manage' },
  { key: 'employment', href: '/employment/new', permission: 'employment.employment.manage' },
  { key: 'leave', href: '/leave/setup', permission: 'leave.policy.manage' },
];

/**
 * Whether the company is already set up: it has at least one job. "Get started" is for a new
 * company only (owner test 10 Dec 2026: setting up the company is done rarely, so a card that asks
 * for it every day was not reasonable). Unknown (the read did not answer) counts as set up.
 */
const isSetUp = async (profile: SessionProfile | undefined): Promise<boolean> => {
  if (!START.some((step) => holds(profile, step.permission))) return true;
  const jobs = await apiRead<{ readonly total?: number; readonly items?: readonly unknown[] }>(
    '/employments?page=1&size=1',
  );
  return jobs === undefined || (jobs.total ?? jobs.items?.length ?? 0) > 0;
};

const GetStarted = ({
  t,
  language,
  profile,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly profile: SessionProfile | undefined;
}): ReactNode => {
  const steps = START.filter((step) => holds(profile, step.permission));
  if (steps.length === 0) return null;
  return (
    <Card className="work-panel flex flex-col gap-4 rounded-2xl p-5">
      <h2 className="flex items-center gap-3 font-display text-lg font-bold">
        <span aria-hidden="true" className="text-primary">
          <UiIcon name="rocket" size={26} />
        </span>
        {t('admin.home.getStarted')}
      </h2>
      <ol className="work-stagger flex flex-col">
        {steps.map((step, index) => (
          <li key={step.key} className="relative flex gap-3 pb-4 last:pb-0">
            {index === steps.length - 1 ? null : (
              <span
                aria-hidden="true"
                className="absolute start-4 top-9 bottom-1 w-px -translate-x-1/2 bg-border rtl:translate-x-1/2"
              />
            )}
            <span
              aria-hidden="true"
              className="flex size-8 shrink-0 items-center justify-center rounded-full border border-primary/30 bg-primary/10 text-sm font-semibold text-primary"
            >
              {String(index + 1)}
            </span>
            <span className="flex min-w-0 flex-col gap-0.5 pt-1">
              <a
                href={`${step.href}?lang=${language}`}
                className="text-sm font-semibold text-foreground underline-offset-4 hover:text-primary hover:underline"
              >
                <span className="sr-only">{`${String(index + 1)}. `}</span>
                {t(`admin.home.start.${step.key}.title`)}
              </a>
              <span className="text-sm text-muted-foreground">
                {t(`admin.home.start.${step.key}.lead`)}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </Card>
  );
};

interface SelfService {
  readonly key: 'myTeam' | 'myApp';
  readonly href: '/team' | '/me';
}

/**
 * The person's own apps on this host, team first: the manager portal links to the manager's own
 * leave, the employee portal does not link to the team. The grants are the ones each portal checks.
 */
const selfServiceOf = (profile: SessionProfile | undefined): readonly SelfService[] => [
  ...(holds(profile, 'leave.read-team') ? [{ key: 'myTeam', href: '/team' } as const] : []),
  ...(holds(profile, 'leave.read-own') ? [{ key: 'myApp', href: '/me' } as const] : []),
];

/** Whether any admin screen other than Approvals, which everyone holds, is open to this person. */
const holdsAdminScreen = (profile: SessionProfile): boolean =>
  navigationFor(profile.grants).some((section) =>
    section.destinations.some((destination) => destination.key !== 'approvals'),
  );

/**
 * Somebody with no HR screen here (an employee, or a line manager) was left on an empty admin home
 * with nothing pointing at their own app (walkthrough 2 Dec). Send them to it instead.
 */
const sendToOwnApp = (
  profile: SessionProfile | undefined,
  own: readonly SelfService[],
  language: string,
): void => {
  const first = own[0];
  if (profile !== undefined && first !== undefined && !holdsAdminScreen(profile)) {
    redirect(`${first.href}/?lang=${language}`);
  }
};

const Greeting = ({
  t,
  language,
  profile,
  today,
  summary,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly profile: SessionProfile | undefined;
  readonly today: string;
  readonly summary: string | undefined;
}): ReactNode => {
  const name = nameIn(profile?.displayName, language);
  const company = nameIn(profile?.organizationName, language);
  const hello = t(`admin.home.hello.${partOfDay(new Date())}`);
  return (
    <PageHeading
      title={name === undefined ? hello : `${hello}, ${name}`}
      lead={[company, dayInWords(today, language), summary]
        .filter((part) => part !== undefined && part !== '')
        .join(' · ')}
    >
      <HomeButtons t={t} language={language} profile={profile} />
    </PageHeading>
  );
};

/** The greeting once the day's figures are in, with the one-line summary under it. */
const GreetingWithSummary = async ({
  data,
  ...greeting
}: {
  readonly data: Promise<HomeData>;
  readonly t: Translate;
  readonly language: Language;
  readonly profile: SessionProfile | undefined;
  readonly today: string;
}): Promise<ReactNode> => <Greeting {...greeting} summary={summaryText(greeting.t, await data)} />;

/** Grey blocks in the shape of the board, while its figures are read. */
const BoardSkeleton = (): ReactNode => (
  <div className="flex flex-col gap-6" aria-busy="true">
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: 4 }, (_, index) => (
        <div key={index} className="h-28 animate-pulse rounded-2xl bg-muted" />
      ))}
    </div>
    <div className="grid gap-6 lg:grid-cols-3">
      {Array.from({ length: 3 }, (_, index) => (
        <div key={index} className="h-64 animate-pulse rounded-2xl bg-muted" />
      ))}
    </div>
  </div>
);

/** Everything on Home that depends on the API's figures. */
const Board = async ({
  t,
  language,
  profile,
  loads,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly profile: SessionProfile | undefined;
  readonly loads: {
    readonly data: Promise<HomeData>;
    readonly more: Promise<HomeMore>;
    readonly setUp: Promise<boolean>;
  };
}): Promise<ReactNode> => {
  const [data, more, setUp] = await Promise.all([loads.data, loads.more, loads.setUp]);

  return (
    <>
      <HomeFigures
        t={t}
        language={language}
        pending={data.pending}
        attendance={data.attendance}
        away={more.away}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        {data.attendance === undefined ? null : (
          <TodayCard t={t} language={language} attendance={data.attendance} />
        )}
        <Decisions t={t} language={language} pending={data.pending} />
        <PayrollPanel t={t} language={language} payroll={data.payroll} payMonth={data.payMonth} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <WeekPanels t={t} language={language} more={more} />
      </div>
      {setUp ? null : <GetStarted t={t} language={language} profile={profile} />}
    </>
  );
};

/**
 * The greeting and the quick actions are on screen at once; the figures stream in behind grey
 * blocks as the API answers (2026-12-13 speed audit, item 5). Before, nothing showed until the
 * slowest of about twenty reads had answered.
 */
const HomePage = async ({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParameters>;
}): Promise<ReactNode> => {
  const { language, t, profile } = await pageContext('/', searchParams);

  if (!(await isSignedIn())) return <AccessState state="unauthenticated" language={language} />;

  sendToOwnApp(profile, selfServiceOf(profile), language);

  const today = todayIn(new Date());
  // Started together here and awaited where they are shown, so no read waits on another.
  const loads = {
    data: loadHome(profile, today, language),
    more: loadHomeMore(profile, today, language, t),
    setUp: isSetUp(profile),
  };
  const greeting = { t, language, profile, today };

  return (
    <div className="mx-auto flex w-full max-w-[96rem] flex-col gap-6 p-6 md:p-8">
      <Suspense fallback={<Greeting {...greeting} summary={undefined} />}>
        <GreetingWithSummary {...greeting} data={loads.data} />
      </Suspense>
      <Suspense fallback={<BoardSkeleton />}>
        <Board t={t} language={language} profile={profile} loads={loads} />
      </Suspense>
      <QuickActions t={t} language={language} profile={profile} />
    </div>
  );
};

export default HomePage;
