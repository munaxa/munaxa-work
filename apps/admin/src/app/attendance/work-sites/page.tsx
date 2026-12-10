import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import type { WorkSitesView } from '@work/attendance/contracts';

import { pageNumberOf } from '../../../attendance/view-frame';
import { CheckingNotice, PeopleRules, SiteForm, SitesList } from '../../../attendance/work-sites';
import { SiteTiles } from '../../../attendance/work-site-tiles';
import { ViewTabs } from '../../../attendance/workspace';
import { apiRead } from '../../../shell/api-request';
import { jobPeople } from '../../../shell/choices';
import { FlashBanner, ReadOnlyNote } from '../../../shell/form-kit';
import { directionOf } from '../../../shell/locale';
import { PageHeading } from '../../../shell/page-parts';
import { pageContext, single, type SearchParameters } from '../../../shell/page-context';
import { holds } from '../../../shell/session-profile';

export const metadata: Metadata = { title: 'Clock-in areas' };

/**
 * Where people may clock in (ADR-0084, owner decision 2 Dec 2026). While at least one site is on,
 * an employee's own clock-in and clock-out from the Munaxa Work app must be
 * made inside a site's area, with the phone's location, or it is refused. HR sets the sites here,
 * holds a person to one site, or marks them remote so they are not checked.
 *
 * Everything here needs `attendance.policy.manage`; without it the screen says so and shows nothing.
 */
interface PageProps {
  readonly searchParams: Promise<SearchParameters>;
}

const EMPTY: WorkSitesView = { checking: false, sites: [], rules: [] };

const WorkSitesPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/attendance/work-sites', searchParams);
  const { language, t, profile, back } = context;
  const can = holds(profile, 'attendance.policy.manage');
  const edit = single((await searchParams)['edit']);
  const [view, people] = can
    ? await Promise.all([apiRead<WorkSitesView>('/attendance/work-sites'), jobPeople(language)])
    : [undefined, []];
  const shown = view ?? EMPTY;
  const editing = shown.sites.find((site) => site.id === edit);
  const props = { t, language, back };

  return (
    <div
      dir={directionOf(language)}
      lang={language}
      className="mx-auto flex w-full max-w-[96rem] flex-col gap-6 p-6 md:p-8"
    >
      <PageHeading
        icon="building"
        title={t('admin.workSites.title')}
        lead={t('admin.workSites.lead')}
      />
      <ViewTabs t={t} language={language} current="workSites" workSites />
      <FlashBanner flash={context.flash} language={language} />
      {!can ? (
        <ReadOnlyNote language={language} />
      ) : (
        <>
          <SiteTiles t={t} view={shown} />
          <CheckingNotice {...props} view={shown} />
          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <SitesList {...props} sites={shown.sites} />
            <SiteForm {...props} sites={shown.sites} editing={editing} />
          </div>
          <PeopleRules
            {...props}
            sites={shown.sites}
            rules={shown.rules}
            people={people}
            page={pageNumberOf(single((await searchParams)['rulesPage']))}
          />
        </>
      )}
    </div>
  );
};

export default WorkSitesPage;
