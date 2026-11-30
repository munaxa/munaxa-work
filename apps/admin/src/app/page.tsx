import type { ReactNode } from 'react';
import { Card } from '@munaxa/ui';

import { navigationFor } from '../shell/navigation';
import { AccessState } from '../shell/access-state';
import { pageContext, type SearchParameters } from '../shell/page-context';
import { isSignedIn } from '../shell/platform-session';
import { holds, nameIn, type SessionProfile } from '../shell/session-profile';
import type { Translate } from '../shell/locale';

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
    <Card className="flex flex-col gap-3 p-6">
      <h2 className="text-lg font-medium">{t('admin.home.getStarted')}</h2>
      <ol className="flex flex-col gap-3">
        {steps.map((step, index) => (
          <li key={step.key} className="flex flex-col gap-0.5">
            <a
              href={`${step.href}?lang=${language}`}
              className="text-sm font-medium underline underline-offset-4"
            >
              {`${String(index + 1)}. ${t(`admin.home.start.${step.key}.title`)}`}
            </a>
            <span className="text-sm text-muted-foreground">
              {t(`admin.home.start.${step.key}.lead`)}
            </span>
          </li>
        ))}
      </ol>
    </Card>
  );
};

const HomePage = async ({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParameters>;
}): Promise<ReactNode> => {
  const { language, t, profile } = await pageContext('/', searchParams);

  if (!(await isSignedIn())) return <AccessState state="unauthenticated" language={language} />;

  const name = nameIn(profile?.displayName, language);
  const company = nameIn(profile?.organizationName, language);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 p-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">
          {name === undefined
            ? t('admin.home.title')
            : t('admin.home.greeting').replace('{name}', name)}
        </h1>
        <p className="text-sm opacity-80">
          {company === undefined ? t('admin.home.lead') : company}
        </p>
      </header>

      <GetStarted t={t} language={language} profile={profile} />

      {navigationFor(profile?.grants).map((section) => (
        <Card key={section.key} className="flex flex-col gap-3 p-6">
          <h2 className="text-lg font-medium">{t(`admin.group.${section.key}`)}</h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {section.destinations.map((entry) => (
              <li key={entry.key}>
                <a
                  href={`${entry.href}?lang=${language}`}
                  className="text-sm underline underline-offset-4"
                >
                  {t(`admin.nav.${entry.key}`)}
                </a>
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  );
};

export default HomePage;
