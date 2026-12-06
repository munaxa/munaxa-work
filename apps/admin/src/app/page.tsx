import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { Card } from '@munaxa/ui';

import { hrefIn, labelOf, navigationFor, type NavigationDestination } from '../shell/navigation';
import { AccessState } from '../shell/access-state';
import { pageContext, type SearchParameters } from '../shell/page-context';
import { isSignedIn } from '../shell/platform-session';
import { holds, nameIn, type SessionProfile } from '../shell/session-profile';
import type { Translate } from '../shell/locale';
import { todayIn } from '../attendance/exact';
import { navIcon } from '../shell/nav-icons';
import { Decisions, QuickActions, Summary, loadHome } from '../home/sections';
import { PayrollCard } from '../home/payroll-card';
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
    <Card className="flex flex-col gap-4 rounded-2xl p-5">
      <h2 className="font-display text-lg font-semibold">{t('admin.home.getStarted')}</h2>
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

/** One screen, or a folder's first screen under the folder's name. */
const ScreenLink = ({
  t,
  language,
  entry,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly entry: NavigationDestination;
}): ReactNode => (
  <a
    href={hrefIn(entry.href, language)}
    className="work-lift flex items-center gap-2.5 rounded-xl border border-border bg-background/60 px-3 py-2 text-sm font-medium hover:border-primary/40 hover:text-primary"
  >
    <span
      aria-hidden="true"
      className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary [&_svg]:size-3.5"
    >
      {navIcon(entry.key)}
    </span>
    <span className="truncate">{t(labelOf(entry))}</span>
  </a>
);

/** Every screen the reader can open, grouped as the rail groups them. */
const ScreenLinks = ({
  t,
  language,
  profile,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly profile: SessionProfile | undefined;
}): ReactNode => (
  <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
    {navigationFor(profile?.grants).map((section) => (
      <Card key={section.key} className="flex flex-col gap-3 rounded-2xl p-5">
        <h2 className="font-display text-base font-semibold">{t(`admin.group.${section.key}`)}</h2>
        <ul className="grid gap-2 sm:grid-cols-2">
          {section.destinations.map((entry) => (
            <li key={entry.key} className={entry.children === undefined ? '' : 'sm:col-span-2'}>
              <ScreenLink t={t} language={language} entry={entry} />
              {entry.children === undefined ? null : (
                <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 ps-12 text-xs">
                  {entry.children.map((child) => (
                    <li key={child.key}>
                      <a
                        href={hrefIn(child.href, language)}
                        className="text-muted-foreground underline-offset-4 hover:text-primary hover:underline"
                      >
                        {t(labelOf(child))}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </Card>
    ))}
  </div>
);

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

const ForYou = ({
  t,
  language,
  links,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly links: readonly SelfService[];
}): ReactNode =>
  links.length === 0 ? null : (
    <Card className="flex flex-col gap-3 rounded-2xl p-5">
      <h2 className="font-display text-base font-semibold">{t('admin.home.forYou')}</h2>
      <ul className="flex flex-wrap gap-4">
        {links.map((link) => (
          <li key={link.key}>
            <a
              href={`${link.href}/?lang=${language}`}
              className="text-sm underline underline-offset-4"
            >
              {t(`admin.home.${link.key}`)}
            </a>
          </li>
        ))}
      </ul>
    </Card>
  );

const HomePage = async ({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParameters>;
}): Promise<ReactNode> => {
  const { language, t, profile } = await pageContext('/', searchParams);

  if (!(await isSignedIn())) return <AccessState state="unauthenticated" language={language} />;

  const own = selfServiceOf(profile);
  sendToOwnApp(profile, own, language);

  const name = nameIn(profile?.displayName, language);
  const company = nameIn(profile?.organizationName, language);
  const data = await loadHome(profile, todayIn(new Date()));

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-6 md:p-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium text-primary">
            {company === undefined ? t('admin.home.lead') : company}
          </p>
          <h1 className="font-display text-3xl font-semibold tracking-tight">
            {name === undefined
              ? t('admin.home.title')
              : t('admin.home.greeting').replace('{name}', name)}
          </h1>
          <Summary t={t} data={data} />
        </div>
        <QuickActions t={t} language={language} profile={profile} />
      </header>

      {data.attendance === undefined && data.payroll === undefined ? null : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
          <TodayCard t={t} language={language} attendance={data.attendance} />
          <PayrollCard t={t} language={language} payroll={data.payroll} />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Decisions t={t} language={language} pending={data.pending} />
        <GetStarted t={t} language={language} profile={profile} />
      </div>

      <ForYou t={t} language={language} links={own} />
      <ScreenLinks t={t} language={language} profile={profile} />
    </div>
  );
};

export default HomePage;
