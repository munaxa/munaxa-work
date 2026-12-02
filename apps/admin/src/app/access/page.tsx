import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Page, PageHeader, Stack } from '@munaxa/ui';

import { PAGE_SIZE, loadMembers, loadRoleCatalogue } from '../../access/api';
import { InviteColleague } from '../../access/invite-colleague';
import { MembersTable } from '../../access/sections';
import { AccessState } from '../../shell/access-state';
import { FlashBanner } from '../../shell/form-kit';
import { directionOf } from '../../shell/locale';
import { pageContext, type SearchParameters } from '../../shell/page-context';

/**
 * Roles and access: the members of this company, each linking to the Munaxa Work roles they hold.
 * Behind `identity.membership.manage`, like the role changes themselves.
 */

export const metadata: Metadata = { title: 'Roles and access' };

const AccessPage = async ({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParameters>;
}): Promise<ReactNode> => {
  const context = await pageContext('/access', searchParams);
  const { language, t } = context;
  const page = Math.max(1, Number(context.parameter('page') ?? '1') || 1);
  const [listed, roles] = await Promise.all([loadMembers(page), loadRoleCatalogue()]);
  const last = listed.kind === 'ok' ? Math.max(1, Math.ceil(listed.value.total / PAGE_SIZE)) : 1;

  return (
    <div dir={directionOf(language)} lang={language}>
      <Page width="wide">
        <PageHeader title={t('admin.roles.title')} description={t('admin.roles.lead')} />
        <FlashBanner flash={context.flash} language={language} />
        {listed.kind === 'ok' ? (
          <Stack gap={4}>
            {roles.length > 0 ? <InviteColleague t={t} language={language} roles={roles} /> : null}
            <MembersTable t={t} language={language} members={listed.value.members} />
            {last > 1 ? (
              <nav className="flex gap-4 text-sm">
                {page > 1 ? (
                  <a href={`/access?lang=${language}&page=${String(page - 1)}`}>
                    {t('admin.roles.previous')}
                  </a>
                ) : null}
                {page < last ? (
                  <a href={`/access?lang=${language}&page=${String(page + 1)}`}>
                    {t('admin.roles.next')}
                  </a>
                ) : null}
              </nav>
            ) : null}
          </Stack>
        ) : (
          <AccessState state={listed.kind} language={language} screen={t('admin.nav.access')} />
        )}
      </Page>
    </div>
  );
};

export default AccessPage;
