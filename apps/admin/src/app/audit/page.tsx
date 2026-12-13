import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Page, PageHeader, Stack } from '@munaxa/ui';

import { AUDIT_PATHS, answeredNothing, loadAuditWorkspace } from '../../audit/api';
import {
  DisclosuresSection,
  LeaveAdjustmentsSection,
  PayAdjustmentsSection,
} from '../../audit/sections';
import { AccessState } from '../../shell/access-state';
import { employmentNames, jobLookup, jobPeople } from '../../shell/choices';
import { actorJobs } from '../../shell/actors';
import { directionOf } from '../../shell/locale';
import { pageContext, type SearchParameters } from '../../shell/page-context';
import { accessOf } from '../../shell/screen-access';

/**
 * Audit, for HR (M-8): who was shown a national ID or passport number, who changed pay by hand,
 * and who moved a leave balance by hand. Read-only: an audit trail is evidence and nothing here
 * edits it. Each trail is its own read behind its own permission.
 */

export const metadata: Metadata = { title: 'Audit' };

const AuditPage = async ({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParameters>;
}): Promise<ReactNode> => {
  const { language, t } = await pageContext('/audit', searchParams);
  const [workspace, people] = await Promise.all([loadAuditWorkspace(), employmentNames(language)]);
  // Who acted, by name (owner test, 13 Dec 2026): administrators with no job included.
  const actors = await actorJobs(
    [
      ...(workspace.disclosures?.items ?? []).map((item) => item.actor),
      ...(workspace.payAdjustments?.items ?? []).map((item) => item.requestedBy),
      ...(workspace.leaveAdjustments?.items ?? []).map((item) => item.adjustedBy),
    ],
    jobLookup(await jobPeople(language)),
    language,
  );
  const nothing = answeredNothing(workspace);
  const access = nothing ? await accessOf(AUDIT_PATHS.disclosures) : 'ok';

  return (
    <div dir={directionOf(language)} lang={language}>
      <Page width="wide">
        <PageHeader title={t('admin.audit.title')} description={t('admin.audit.lead')} />
        {nothing ? (
          <AccessState state={access} language={language} screen={t('admin.nav.audit')} />
        ) : (
          <Stack gap={8}>
            <DisclosuresSection
              t={t}
              language={language}
              trail={workspace.disclosures}
              people={people}
              actors={actors}
            />
            <PayAdjustmentsSection
              t={t}
              language={language}
              trail={workspace.payAdjustments}
              people={people}
              actors={actors}
            />
            <LeaveAdjustmentsSection
              t={t}
              language={language}
              trail={workspace.leaveAdjustments}
              people={people}
              actors={actors}
            />
          </Stack>
        )}
      </Page>
    </div>
  );
};

export default AuditPage;
