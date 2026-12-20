import type { ReactNode } from 'react';

import { InlineAction } from '../shell/form-kit';
import { giveRole, takeRole } from './actions';
import { isExtra, shortRoleName, type Member, type WorkRole } from './api';
import { UnreadNote, keysOf, known, pageQuery, type BoardProps } from './board';
import { memberName } from './sections';
import { EMPLOYEE_ROLE } from './outside-rules';
import { HolderList, PeoplePicker } from './role-people';

/**
 * The Roles tab of Settings > Users and roles (owner, 13 Dec 2026): each ready-made role and each
 * extra permission, who on this page holds it, and give or take in a side panel. Only people whose
 * roles were read are offered, and never the reader (Identity refuses giving a role to oneself).
 */

const holdersOf = (props: BoardProps, key: string): readonly Member[] =>
  props.members.filter((member) => keysOf(props.held, member).includes(key));

const RoleCard = (
  props: BoardProps & { readonly role: WorkRole; readonly chosen: boolean },
): ReactNode => {
  const { t, language, role, chosen } = props;
  return (
    <a
      href={`/access?tab=roles&role=${role.key}&lang=${language}${pageQuery(props.page)}#role`}
      aria-current={chosen ? 'true' : undefined}
      className={`flex flex-col gap-2 rounded-2xl border bg-card p-4 hover:border-[#b8457a] ${chosen ? 'border-2 border-[#b8457a]' : 'border-border'}`}
    >
      <span className="font-semibold">{shortRoleName(role)}</span>
      {role.description === null ? null : (
        <span className="line-clamp-3 text-xs text-muted-foreground">{role.description}</span>
      )}
      <span className="flex gap-2 text-xs">
        <span className="rounded-md border border-border px-2 py-0.5">
          {t('admin.users.holders').replace('{count}', String(holdersOf(props, role.key).length))}
        </span>
        {role.requiresMfa ? (
          <span className="rounded-md border border-border px-2 py-0.5">
            {t('admin.users.twoStep')}
          </span>
        ) : null}
      </span>
    </a>
  );
};

const GiveForm = ({
  t,
  language,
  role,
  back,
  others,
}: BoardProps & {
  readonly role: WorkRole;
  readonly back: string;
  readonly others: readonly Member[];
}): ReactNode =>
  others.length === 0 ? null : (
    <form action={giveRole} className="flex flex-col gap-2">
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="roleKey" value={role.key} />
      <span className="text-sm font-semibold">{t('admin.users.giveTo')}</span>
      <PeoplePicker
        people={others.map((member) => ({ id: member.id, name: memberName(t, language, member) }))}
        search={t('admin.users.searchPeople')}
        picked={t('admin.users.picked')}
      />
      <button
        type="submit"
        className="w-fit rounded-xl bg-[#5b1a2b] px-4 py-2 text-sm font-semibold text-white"
      >
        {t('admin.users.giveRole')}
      </button>
    </form>
  );

/** The Employee role is every login's (owner, 20 Dec 2026): a count and a link, not a list. */
const EveryEmployee = (props: BoardProps & { readonly holders: readonly Member[] }): ReactNode => (
  <div className="flex flex-col gap-2 text-sm">
    <p className="font-semibold">
      {props.t('admin.users.allEmployees').replace('{count}', String(props.holders.length))}
    </p>
    <p className="text-muted-foreground">{props.t('admin.users.allEmployeesLead')}</p>
    <a
      className="font-semibold text-primary hover:underline"
      href={`/access?who=employees&lang=${props.language}`}
    >
      {props.t('admin.users.seeEmployees')} →
    </a>
  </div>
);

const Holders = (
  props: BoardProps & {
    readonly role: WorkRole;
    readonly back: string;
    readonly holders: readonly Member[];
  },
): ReactNode => {
  const { t, language, role, back, holders } = props;
  return (
    <>
      <HolderList
        holders={holders.map((member) => ({
          id: member.id,
          name: memberName(t, language, member),
          action: (
            <InlineAction
              action={takeRole}
              back={back}
              fields={{ membershipId: member.id, roleKey: role.key }}
              label={t('admin.users.takeAway')}
            />
          ),
        }))}
        search={t('admin.users.searchHolders')}
        pagesLabel={t('admin.users.pages')}
        none={t('admin.users.noHolders')}
      />
      {holders.length === 0 ? null : (
        <a
          className="text-sm font-semibold text-primary hover:underline"
          href={`/access?role=${encodeURIComponent(role.key)}&lang=${language}`}
        >
          {t('admin.users.seeAllWith')} →
        </a>
      )}
    </>
  );
};

const RolePanel = (
  props: BoardProps & { readonly role: WorkRole; readonly back: string },
): ReactNode => {
  const { t, role } = props;
  const holders = holdersOf(props, role.key);
  const others = props.members.filter(
    (member) => known(props.held, member) && !holders.includes(member) && member.id !== props.self,
  );
  const partial = props.total > props.members.length;
  const everyone = role.key === EMPLOYEE_ROLE;
  return (
    <aside
      id="role"
      className="flex scroll-mt-24 flex-col gap-3 rounded-2xl border border-border bg-card p-5"
    >
      <p className="text-xs text-muted-foreground">
        {isExtra(role.key) ? t('admin.users.extraLabel') : t('admin.users.roleLabel')}
      </p>
      <h2 className="text-xl font-semibold">{shortRoleName(role)}</h2>
      {role.description === null ? null : (
        <p className="text-sm text-muted-foreground">{role.description}</p>
      )}
      {everyone ? (
        <EveryEmployee {...props} holders={holders} />
      ) : (
        <>
          <h3 className="text-sm font-semibold">
            {t(partial ? 'admin.users.whoHasOnPage' : 'admin.users.whoHas').replace(
              '{count}',
              String(holders.length),
            )}
          </h3>
          <Holders {...props} holders={holders} />
          <GiveForm {...props} others={others} />
        </>
      )}
      <UnreadNote {...props} />
      {partial ? (
        <p className="text-xs text-muted-foreground">
          {t('admin.users.firstPageNote').replace('{count}', String(props.members.length))}
        </p>
      ) : null}
    </aside>
  );
};

export const RolesTab = (
  props: BoardProps & { readonly chosen: string | undefined; readonly back: string },
): ReactNode => {
  const { t, catalogue, chosen } = props;
  const role = catalogue.find((one) => one.key === chosen);
  const group = (title: string, roles: readonly WorkRole[]): ReactNode => (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold text-muted-foreground">{title}</h2>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {roles.map((one) => (
          <RoleCard key={one.key} {...props} role={one} chosen={one.key === chosen} />
        ))}
      </div>
    </section>
  );
  return (
    <div className={`grid gap-6 ${role === undefined ? '' : 'xl:grid-cols-[1fr_22rem]'}`}>
      <div className="flex flex-col gap-6">
        {group(
          t('admin.users.readyMade'),
          catalogue.filter((one) => !isExtra(one.key)),
        )}
        {group(
          t('admin.users.extras'),
          catalogue.filter((one) => isExtra(one.key)),
        )}
      </div>
      {role === undefined ? null : <RolePanel {...props} role={role} />}
    </div>
  );
};
