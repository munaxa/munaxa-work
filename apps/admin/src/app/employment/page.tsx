import type { ReactNode } from 'react';

import { loadDirectory, type DirectoryRow } from '../../employment/directory-data';
import {
  choicesOf,
  pageHref,
  pageOf,
  queryOf,
  type DirectoryQuery,
} from '../../employment/directory-query';
import {
  DirectorySearch,
  DirectoryTable,
  type Translators,
} from '../../employment/directory-table';
import { translator as employmentTranslator } from '../../employment/locale';
import { AccessState } from '../../shell/access-state';
import { directionOf, type Language, type Translate } from '../../shell/locale';
import { pageContext, type SearchParameters } from '../../shell/page-context';
import { EmptyState, PageHeading } from '../../shell/page-parts';
import { PageNumbers } from '../../shell/page-numbers';
import { accessOf } from '../../shell/screen-access';
import { holds } from '../../shell/session-profile';
import { UiIcon } from '../../shell/ui-icons';

/**
 * People > Employment: every job in the company (owner mockup, 10 Dec 2026).
 *
 * Presentation only: it reads the API and holds no rule about which status changes are allowed.
 * The heading carries the total and "Give someone a job"; under it the search, the Status and Type
 * filters and the order (the mockup's Start date filter is left out at the owner's word), then the
 * list ten jobs a page.
 *
 * **`?asOf=`** still renders the jobs as at a date, and the name still opens the job on that date.
 * **`?lang=ar`** switches language and direction together.
 */

interface PageProps {
  readonly searchParams: Promise<SearchParameters>;
}

const Heading = ({
  t,
  language,
  total,
  canCreate,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly total: number | undefined;
  readonly canCreate: boolean;
}): ReactNode => (
  <PageHeading
    icon="fileUser"
    title={t('admin.employment.title')}
    lead={t('admin.employment.lead')}
    actions={
      <>
        {total === undefined ? null : (
          <span className="work-tone-rose flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold">
            <UiIcon name="users" size={18} />
            {t('admin.employment.total')}: <bdi>{total}</bdi>
          </span>
        )}
        {canCreate ? (
          <a
            href={`/employment/new?lang=${language}`}
            className="flex h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
          >
            <UiIcon name="plus" size={18} />
            {t('admin.employment.add')}
          </a>
        ) : null}
      </>
    }
  />
);

/** The search, filters and order, then the list and its pages, or why there is nothing to list. */
const DirectoryBody = ({
  rows,
  query,
  asOf,
  ...translators
}: Translators & {
  readonly rows: readonly DirectoryRow[];
  readonly query: DirectoryQuery;
  readonly asOf: string | undefined;
}): ReactNode => {
  const { t, language } = translators;
  const result = pageOf(rows, query, language);
  return (
    <>
      <DirectorySearch {...translators} query={query} choices={choicesOf(rows)} asOf={asOf} />
      {result.rows.length === 0 ? (
        <div className="work-panel rounded-2xl border border-border bg-card">
          <EmptyState
            icon="fileUser"
            title={rows.length === 0 ? t('admin.employment.none') : t('admin.employment.noMatch')}
          />
        </div>
      ) : (
        <DirectoryTable
          {...translators}
          rows={result.rows}
          asOf={asOf}
          footer={
            <PageNumbers
              t={t}
              language={language}
              position={result}
              href={(page) => pageHref(language, query, asOf, page)}
            />
          }
        />
      )}
    </>
  );
};

const EmploymentPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const { language, t, profile, parameter } = await pageContext('/employment', searchParams);
  const asOf = parameter('asOf');
  const employment = employmentTranslator(language);
  const directory = await loadDirectory(language, asOf);
  // H-3: an empty list says why: not permitted, signed out, or unavailable.
  const access = directory.unavailable ? await accessOf('/employments?page=1&size=1') : 'ok';
  const query = queryOf(parameter);
  const translators = { t, employment, language };

  return (
    <div
      dir={directionOf(language)}
      lang={language}
      className="mx-auto flex w-full max-w-[96rem] flex-col gap-6 p-6 md:p-8"
    >
      <Heading
        t={t}
        language={language}
        total={directory.unavailable ? undefined : directory.rows.length}
        canCreate={holds(profile, 'employment.employment.manage')}
      />
      {access !== 'ok' ? (
        <AccessState state={access} language={language} screen={t('admin.nav.employment')} />
      ) : (
        <DirectoryBody {...translators} rows={directory.rows} query={query} asOf={asOf} />
      )}
    </div>
  );
};

export default EmploymentPage;
