import type { ReactNode } from 'react';
import { Card } from '@munaxa/ui';

import { InlineAction, SelectInput } from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';
import { Pill } from '../shell/page-tabs';
import { StatBoard } from '../shell/stat-board';
import { nameIn } from '../shell/session-profile';
import { giveRole, takeRole } from './actions';
import { isExtra, shortRoleName, type HeldRole, type Member, type WorkRole } from './api';
import { memberName } from './sections';

/**
 * Settings > Users and roles (redesigned, owner 13 Dec 2026): everyone who can sign in, employees
 * and outside people, with the roles each holds; and the ready-made roles with what each allows and
 * who holds it. Extra permissions beside a person's roles are small `work-extra-` roles, given and
 * taken like any other, so every Identity rule still applies.
 *
 * Roles are read per person on the page (25 at most); a person whose roles could not be read shows
 * a dash, never "no roles".
 */

export const WHO = ['all', 'employees', 'outside', 'extra', 'invited'] as const;
export type Who = (typeof WHO)[number];

export interface BoardProps {
  readonly t: Translate;
  readonly language: Language;
  readonly members: readonly Member[];
  readonly total: number;
  readonly held: ReadonlyMap<string, readonly HeldRole[]>;
  readonly catalogue: readonly WorkRole[];
}

const keysOf = (
  held: ReadonlyMap<string, readonly HeldRole[]>,
  member: Member,
): readonly string[] => (held.get(member.id) ?? []).map((role) => role.key);

export const isEmployee = (
  held: ReadonlyMap<string, readonly HeldRole[]>,
  member: Member,
): boolean =>
  keysOf(held, member).includes('work-employee') ||
  (member.signIn?.employeeNumber ?? undefined) !== undefined;

const invited = (member: Member): boolean =>
  member.status === 'invited' || member.signIn?.invitationPending === true;

export const matches = (who: Who, held: BoardProps['held'], member: Member): boolean => {
  if (who === 'employees') return isEmployee(held, member);
  if (who === 'outside') return !isEmployee(held, member);
  if (who === 'extra') return keysOf(held, member).some(isExtra);
  if (who === 'invited') return invited(member);
  return true;
};

export const AccessFigures = ({ t, language, members, total, held }: BoardProps): ReactNode => {
  const count = (test: (member: Member) => boolean): number => members.filter(test).length;
  return (
    <StatBoard
      lead={{
        key: 'people',
        label: t('admin.users.board.people'),
        value: total,
        ...(total > members.length
          ? { hint: t('admin.users.board.firstPage').replace('{count}', String(members.length)) }
          : {}),
        action: {
          label: t('admin.users.board.invitations'),
          href: `/access?who=invited&lang=${language}`,
        },
      }}
      figures={[
        {
          key: 'extra',
          label: t('admin.users.board.extra'),
          value: count((member) => keysOf(held, member).some(isExtra)),
          href: `/access?who=extra&lang=${language}`,
        },
        {
          key: 'outside',
          label: t('admin.users.board.outside'),
          value: count((member) => !isEmployee(held, member)),
          href: `/access?who=outside&lang=${language}`,
        },
        {
          key: 'admins',
          label: t('admin.users.board.admins'),
          value: count((member) => keysOf(held, member).includes('work-org-admin')),
        },
        {
          key: 'invited',
          label: t('admin.users.board.invited'),
          value: count(invited),
          href: `/access?who=invited&lang=${language}`,
        },
      ]}
    />
  );
};

export const WhoChips = ({
  t,
  language,
  who,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly who: Who;
}): ReactNode => (
  <nav aria-label={t('admin.users.who.label')} className="flex flex-wrap gap-2">
    {WHO.map((one) => (
      <a
        key={one}
        href={`/access?who=${one}&lang=${language}`}
        aria-current={one === who ? 'true' : undefined}
        className={`rounded-full border px-3 py-1 text-sm ${one === who ? 'border-[#5b1a2b] bg-[#5b1a2b] text-white' : 'border-border bg-card'}`}
      >
        {t(`admin.users.who.${one}`)}
      </a>
    ))}
  </nav>
);

const RoleChips = ({
  catalogue,
  roles,
}: {
  readonly catalogue: readonly WorkRole[];
  readonly roles: readonly HeldRole[] | undefined;
}): ReactNode => {
  if (roles === undefined) return '—';
  const byKey = new Map(catalogue.map((role) => [role.key, role]));
  return (
    <span className="flex flex-wrap gap-1">
      {roles.map((held) => {
        const role = byKey.get(held.key);
        return (
          <span
            key={held.key}
            className={`rounded-md px-2 py-0.5 text-xs font-medium ${isExtra(held.key) ? 'border border-dashed border-[#b8457a] text-[#5b1a2b]' : 'bg-[#f7eef2] text-[#5b1a2b]'}`}
          >
            {role === undefined ? held.key : shortRoleName(role)}
          </span>
        );
      })}
    </span>
  );
};

const Th = ({ children }: { readonly children?: ReactNode }): ReactNode => (
  <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">{children}</th>
);

const PersonCell = ({
  t,
  language,
  member,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly member: Member;
}): ReactNode => (
  <td className="px-4 py-3">
    <span className="block font-semibold">{memberName(t, language, member)}</span>
    {member.jobTitle === undefined ? null : (
      <span className="block text-xs text-muted-foreground">
        {nameIn(member.jobTitle, language) ?? ''}
      </span>
    )}
    <bdi dir="ltr" className="text-xs text-muted-foreground">
      {member.signIn?.email ?? member.signIn?.employeeNumber ?? ''}
    </bdi>
  </td>
);

export const PeopleTable = (props: BoardProps & { readonly who: Who }): ReactNode => {
  const { t, language, members, held, catalogue, who } = props;
  const rows = members.filter((member) => matches(who, held, member));
  if (rows.length === 0)
    return <p className="text-sm text-muted-foreground">{t('admin.roles.noMembers')}</p>;
  return (
    <Card className="overflow-x-auto p-0">
      <table className="w-full text-sm">
        <thead className="border-b border-border">
          <tr>
            <Th>{t('admin.users.column.person')}</Th>
            <Th>{t('admin.users.column.type')}</Th>
            <Th>{t('admin.users.column.roles')}</Th>
            <Th>{t('admin.users.column.status')}</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {rows.map((member) => (
            <tr key={member.id} className="border-t border-border">
              <PersonCell t={t} language={language} member={member} />
              <td className="px-4 py-3">
                {isEmployee(held, member) ? (
                  <Pill tone="neutral">{t('admin.users.type.employee')}</Pill>
                ) : (
                  <Pill tone="waiting">{t('admin.users.type.outside')}</Pill>
                )}
              </td>
              <td className="px-4 py-3">
                <RoleChips catalogue={catalogue} roles={held.get(member.id)} />
              </td>
              <td className="px-4 py-3">
                {invited(member)
                  ? t('admin.login.state.pending')
                  : t(`admin.roles.memberStatus.${member.status}`)}
              </td>
              <td className="px-4 py-3 text-end">
                <a
                  href={`/access/${member.id}?lang=${language}`}
                  className="text-sm font-semibold text-[#5b1a2b] hover:underline"
                >
                  {t('admin.users.manage')} →
                </a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
};

const holdersOf = (props: BoardProps, key: string): readonly Member[] =>
  props.members.filter((member) => keysOf(props.held, member).includes(key));

const RoleCard = (
  props: BoardProps & { readonly role: WorkRole; readonly chosen: boolean },
): ReactNode => {
  const { t, language, role, chosen } = props;
  return (
    <a
      href={`/access?tab=roles&role=${role.key}&lang=${language}#role`}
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
      <SelectInput
        name="membershipId"
        label={t('admin.users.giveTo')}
        required
        placeholder={t('admin.form.choose')}
        choices={others.map((member) => ({
          value: member.id,
          label: memberName(t, language, member),
        }))}
      />
      <button
        type="submit"
        className="w-fit rounded-xl bg-[#5b1a2b] px-4 py-2 text-sm font-semibold text-white"
      >
        {t('admin.users.giveRole')}
      </button>
    </form>
  );

const RolePanel = (
  props: BoardProps & { readonly role: WorkRole; readonly back: string },
): ReactNode => {
  const { t, language, role, back } = props;
  const holders = holdersOf(props, role.key);
  const others = props.members.filter((member) => !holders.includes(member));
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
      <h3 className="text-sm font-semibold">
        {t('admin.users.whoHas').replace('{count}', String(holders.length))}
      </h3>
      <ul className="flex flex-col">
        {holders.map((member) => (
          <li
            key={member.id}
            className="flex items-center justify-between gap-2 border-b border-border py-2 text-sm"
          >
            <span>{memberName(t, language, member)}</span>
            <InlineAction
              action={takeRole}
              back={back}
              fields={{ membershipId: member.id, roleKey: role.key }}
              label={t('admin.users.takeAway')}
            />
          </li>
        ))}
      </ul>
      <GiveForm {...props} others={others} />
      {props.total > props.members.length ? (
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
