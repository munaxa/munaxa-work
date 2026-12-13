import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { PAGE_SIZE, loadHeldRoles, loadMembers, loadRoleCatalogue } from '../../access/api';
import { AccessFigures, PeopleTable, RolesTab, WHO, WhoChips, type Who } from '../../access/board';
import { InviteColleague } from '../../access/invite-colleague';
import { AccessState } from '../../shell/access-state';
import { FlashBanner } from '../../shell/form-kit';
import { directionOf, type Language, type Translate } from '../../shell/locale';
import { BUTTON_OUTLINE, BUTTON_PRIMARY, PageHeading, PageTabs } from '../../shell/page-tabs';
import { pageContext, type SearchParameters } from '../../shell/page-context';

/**
 * Settings > Users and roles (redesigned, owner 13 Dec 2026): two tabs. "People with access" is
 * everyone who can sign in, employees and outside people, with their roles; "Roles" is each
 * ready-made role and each extra permission, what it allows and who holds it. Behind
 * `identity.membership.manage`, like the role changes themselves; Identity decides every change.
 */

export const metadata: Metadata = { title: 'Users and roles' };

const Pager = ({
  t,
  language,
  page,
  last,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly page: number;
  readonly last: number;
}): ReactNode =>
  last > 1 ? (
    <nav className="flex gap-4 text-sm">
      {page > 1 ? (
        <a href={`/access?lang=${language}&page=${String(page - 1)}`}>
          {t('admin.roles.previous')}
        </a>
      ) : null}
      {page < last ? (
        <a href={`/access?lang=${language}&page=${String(page + 1)}`}>{t('admin.roles.next')}</a>
      ) : null}
    </nav>
  ) : null;

const Buttons = ({
  t,
  language,
}: {
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <>
    <a href={`/access?view=invite&lang=${language}`} className={BUTTON_OUTLINE}>
      {t('admin.users.addOutside')}
    </a>
    <a href={`/access?who=employees&lang=${language}`} className={BUTTON_PRIMARY}>
      {t('admin.users.giveToEmployee')}
    </a>
  </>
);

const AccessPage = async ({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParameters>;
}): Promise<ReactNode> => {
  const context = await pageContext('/access', searchParams);
  const { language, t, back } = context;
  const page = Math.max(1, Number(context.parameter('page') ?? '1') || 1);
  const tab = context.parameter('tab') === 'roles' ? 'roles' : 'people';
  const who: Who = WHO.find((one) => one === context.parameter('who')) ?? 'all';
  const invite = context.parameter('view') === 'invite';
  const [listed, catalogue] = await Promise.all([loadMembers(page), loadRoleCatalogue()]);
  const members = listed.kind === 'ok' ? listed.value.members : [];
  const held = await loadHeldRoles(members);
  const total = listed.kind === 'ok' ? listed.value.total : 0;
  const board = { t, language, members, total, held, catalogue };
  const tabs = [
    { key: 'people', label: t('admin.users.tab.people'), href: `/access?lang=${language}` },
    { key: 'roles', label: t('admin.users.tab.roles'), href: `/access?tab=roles&lang=${language}` },
  ];

  return (
    <div dir={directionOf(language)} lang={language} className="flex flex-col gap-6 p-8">
      <PageHeading title={t('admin.users.title')} lead={t('admin.users.lead')}>
        <Buttons t={t} language={language} />
      </PageHeading>
      <FlashBanner flash={context.flash} language={language} />
      {listed.kind !== 'ok' ? (
        <AccessState state={listed.kind} language={language} screen={t('admin.nav.access')} />
      ) : invite ? (
        <InviteColleague t={t} language={language} roles={catalogue} />
      ) : (
        <>
          <PageTabs label={t('admin.users.tab.label')} tabs={tabs} current={tab} />
          {tab === 'roles' ? (
            <RolesTab {...board} chosen={context.parameter('role')} back={back} />
          ) : (
            <>
              <AccessFigures {...board} />
              <WhoChips t={t} language={language} who={who} />
              <PeopleTable {...board} who={who} />
              <Pager
                t={t}
                language={language}
                page={page}
                last={Math.max(1, Math.ceil(total / PAGE_SIZE))}
              />
            </>
          )}
        </>
      )}
    </div>
  );
};

export default AccessPage;
