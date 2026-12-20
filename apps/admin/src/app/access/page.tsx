import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import {
  PAGE_SIZE,
  loadHeldRoles,
  loadMembers,
  loadRoleCatalogue,
  shortRoleName,
} from '../../access/api';
import {
  AccessFigures,
  keysOf,
  PeopleTable,
  UnreadNote,
  WHO,
  type BoardProps,
  type Who,
} from '../../access/board';
import { RolesTab } from '../../access/roles-tab';
import { WhoChips } from '../../access/who-chips';
import { InviteColleague } from '../../access/invite-colleague';
import { AccessState } from '../../shell/access-state';
import { FlashBanner } from '../../shell/form-kit';
import { directionOf, type Language, type Translate } from '../../shell/locale';
import { BUTTON_OUTLINE, BUTTON_PRIMARY, PageHeading, PageTabs } from '../../shell/page-tabs';
import { pageContext, type SearchParameters } from '../../shell/page-context';
import { currentProfile } from '../../shell/session-profile';

/**
 * Settings > Users and roles (redesigned, owner 13 Dec 2026): two tabs. "People with access" is
 * everyone who can sign in, employees and outside people, with their roles; "Roles" is each
 * ready-made role and each extra permission, what it allows and who holds it. Behind
 * `identity.membership.manage`, like the role changes themselves; Identity decides every change.
 */

export const metadata: Metadata = { title: 'Users and roles' };

const Pager = ({
  t,
  base,
  page,
  last,
}: {
  readonly t: Translate;
  /** The address of this tab, with its language, to which the page number is added. */
  readonly base: string;
  readonly page: number;
  readonly last: number;
}): ReactNode =>
  last > 1 ? (
    <nav className="flex gap-4 text-sm">
      {page > 1 ? (
        <a href={`${base}&page=${String(page - 1)}`}>{t('admin.roles.previous')}</a>
      ) : null}
      {page < last ? (
        <a href={`${base}&page=${String(page + 1)}`}>{t('admin.roles.next')}</a>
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

const tabsFor = (
  t: Translate,
  language: Language,
  page: number,
): readonly { key: string; label: string; href: string }[] => {
  const onPage = page > 1 ? `&page=${String(page)}` : '';
  return [
    {
      key: 'people',
      label: t('admin.users.tab.people'),
      href: `/access?lang=${language}${onPage}`,
    },
    {
      key: 'roles',
      label: t('admin.users.tab.roles'),
      href: `/access?tab=roles&lang=${language}${onPage}`,
    },
  ];
};

/** The page of people, the roles each holds, the roles on offer and who is reading. */
const loadAccess = async (page: number) => {
  const [listed, catalogue, profile] = await Promise.all([
    loadMembers(page),
    loadRoleCatalogue(),
    currentProfile(),
  ]);
  const members = listed.kind === 'ok' ? listed.value.members : [];
  const held = await loadHeldRoles(members);
  const total = listed.kind === 'ok' ? listed.value.total : 0;
  return { listed, catalogue, members, held, total, self: profile?.membershipId };
};

/** "See all in People with access" from a role's panel (owner, 20 Dec 2026): only its holders. */
const withRole = (board: BoardProps, role: string | undefined): BoardProps['members'] =>
  role === undefined
    ? board.members
    : board.members.filter((member) => keysOf(board.held, member).includes(role));

const WithRole = ({
  board,
  role,
}: {
  readonly board: BoardProps;
  readonly role: string | undefined;
}): ReactNode => {
  const found = board.catalogue.find((one) => one.key === role);
  return found === undefined ? null : (
    <p className="flex flex-wrap items-center gap-3 text-sm">
      <span className="rounded-full bg-primary/10 px-3 py-1 font-semibold text-primary">
        {board.t('admin.users.onlyRole').replace('{role}', shortRoleName(found))}
      </span>
      <a
        className="font-semibold text-primary hover:underline"
        href={`/access?lang=${board.language}`}
      >
        {board.t('admin.users.showEveryone')}
      </a>
    </p>
  );
};

const Tabbed = ({
  board,
  tab,
  who,
  chosen,
  back,
}: {
  readonly board: BoardProps & { readonly page: number };
  readonly tab: 'people' | 'roles';
  readonly who: Who;
  readonly chosen: string | undefined;
  readonly back: string;
}): ReactNode => {
  const { t, language, page, total } = board;
  const last = Math.max(1, Math.ceil(total / PAGE_SIZE));
  return (
    <>
      <PageTabs
        label={t('admin.users.tab.label')}
        tabs={tabsFor(t, language, page)}
        current={tab}
      />
      {tab === 'roles' ? (
        <>
          <RolesTab {...board} chosen={chosen} back={back} />
          <Pager t={t} base={`/access?tab=roles&lang=${language}`} page={page} last={last} />
        </>
      ) : (
        <>
          <AccessFigures {...board} />
          <UnreadNote {...board} />
          <WhoChips
            label={t('admin.users.who.label')}
            labels={
              Object.fromEntries(WHO.map((one) => [one, t(`admin.users.who.${one}`)])) as Record<
                Who,
                string
              >
            }
            who={who}
          />
          <WithRole board={board} role={chosen} />
          <PeopleTable {...board} members={withRole(board, chosen)} who={who} />
          <Pager t={t} base={`/access?who=${who}&lang=${language}`} page={page} last={last} />
        </>
      )}
    </>
  );
};

const AccessPage = async ({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParameters>;
}): Promise<ReactNode> => {
  const context = await pageContext('/access', searchParams);
  const { language, t, back } = context;
  const page = Math.max(1, Number(context.parameter('page') ?? '1') || 1);
  const who: Who = WHO.find((one) => one === context.parameter('who')) ?? 'all';
  const { listed, catalogue, members, held, total, self } = await loadAccess(page);
  const board = { t, language, members, total, held, catalogue, self, page };

  return (
    <div dir={directionOf(language)} lang={language} className="flex flex-col gap-6 p-8">
      <PageHeading title={t('admin.users.title')} lead={t('admin.users.lead')}>
        <Buttons t={t} language={language} />
      </PageHeading>
      <FlashBanner flash={context.flash} language={language} />
      {listed.kind !== 'ok' ? (
        <AccessState state={listed.kind} language={language} screen={t('admin.nav.access')} />
      ) : context.parameter('view') === 'invite' ? (
        <InviteColleague t={t} language={language} roles={catalogue} />
      ) : (
        <Tabbed
          board={board}
          tab={context.parameter('tab') === 'roles' ? 'roles' : 'people'}
          who={who}
          chosen={context.parameter('role')}
          back={back}
        />
      )}
    </div>
  );
};

export default AccessPage;
