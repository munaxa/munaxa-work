import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import type { WorkSitesView } from '@work/attendance/contracts';

import { CheckingNotice, PeopleRules, SiteForm, SitesList } from '../../../attendance/work-sites';
import { apiRead } from '../../../shell/api-request';
import { employmentChoices, employmentNames } from '../../../shell/choices';
import { FlashBanner, ReadOnlyNote } from '../../../shell/form-kit';
import { directionOf } from '../../../shell/locale';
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
  const [view, jobs, names] = can
    ? await Promise.all([
        apiRead<WorkSitesView>('/attendance/work-sites'),
        employmentChoices(language),
        employmentNames(language),
      ])
    : [undefined, [], new Map<string, string>()];
  const shown = view ?? EMPTY;
  const editing = shown.sites.find((site) => site.id === edit);
  const props = { t, language, back };

  return (
    <div
      dir={directionOf(language)}
      lang={language}
      className="mx-auto flex max-w-4xl flex-col gap-6 p-8"
    >
      <header className="flex flex-col gap-1">
        <a
          className="text-sm underline underline-offset-4"
          href={`/attendance?view=setup&lang=${language}`}
        >
          {t('admin.workSites.back')}
        </a>
        <h1 className="text-2xl font-semibold">{t('admin.workSites.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('admin.workSites.lead')}</p>
      </header>

      <FlashBanner flash={context.flash} language={language} />

      {!can ? (
        <ReadOnlyNote language={language} />
      ) : (
        <>
          <CheckingNotice {...props} view={shown} />
          <SitesList {...props} sites={shown.sites} />
          <SiteForm {...props} sites={shown.sites} editing={editing} />
          <PeopleRules
            {...props}
            sites={shown.sites}
            rules={shown.rules}
            jobs={jobs}
            names={names}
          />
        </>
      )}
    </div>
  );
};

export default WorkSitesPage;
