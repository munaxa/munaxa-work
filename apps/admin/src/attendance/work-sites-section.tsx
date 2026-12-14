import type { ReactNode } from 'react';
import type { WorkSitesView } from '@work/attendance/contracts';

import { apiRead } from '../shell/api-request';
import { jobPeople } from '../shell/choices';
import { ReadOnlyNote } from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';
import { holds, type SessionProfile } from '../shell/session-profile';
import { pageNumberOf } from './view-frame';
import { CheckingNotice, PeopleRules, SiteForm, SitesList } from './work-sites';
import { SiteTiles } from './work-site-tiles';

/**
 * Work sites, the places people may clock in (ADR-0084, owner decision 2 Dec 2026), shown in
 * Settings > Company structure > Work sites (owner, 14 Dec 2026: moved here from Attendance).
 * While at least one site is on, an employee's own clock-in and clock-out from the Munaxa Work app
 * must be made inside a site's area. Everything here needs `attendance.policy.manage`.
 */
const EMPTY: WorkSitesView = { checking: false, sites: [], rules: [] };

export const workSitesBack = (language: Language): string =>
  `/organization?view=sites&lang=${language}`;

export const WorkSitesSection = async ({
  t,
  language,
  profile,
  edit,
  rulesPage,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly profile: SessionProfile | undefined;
  readonly edit: string | undefined;
  readonly rulesPage: string | undefined;
}): Promise<ReactNode> => {
  if (!holds(profile, 'attendance.policy.manage')) return <ReadOnlyNote language={language} />;
  const [view, people] = await Promise.all([
    apiRead<WorkSitesView>('/attendance/work-sites'),
    jobPeople(language),
  ]);
  const shown = view ?? EMPTY;
  const props = { t, language, back: workSitesBack(language) };
  return (
    <>
      <SiteTiles t={t} view={shown} />
      <CheckingNotice {...props} view={shown} />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <SitesList {...props} sites={shown.sites} />
        <SiteForm
          {...props}
          sites={shown.sites}
          editing={shown.sites.find((site) => site.id === edit)}
        />
      </div>
      <PeopleRules
        {...props}
        sites={shown.sites}
        rules={shown.rules}
        people={people}
        page={pageNumberOf(rulesPage)}
      />
    </>
  );
};
