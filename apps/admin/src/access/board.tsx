import type { ReactNode } from 'react';
import { Card } from '@munaxa/ui';

import type { Language, Translate } from '../shell/locale';
import { Pill } from '../shell/page-tabs';
import { StatBoard } from '../shell/stat-board';
import { nameIn } from '../shell/session-profile';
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
  /** The signed-in person's membership: Identity refuses giving a role to oneself. */
  readonly self?: string | undefined;
  /** The page of people shown, carried on every link so the Roles tab sees the same people. */
  readonly page?: number;
}

export const keysOf = (
  held: ReadonlyMap<string, readonly HeldRole[]>,
  member: Member,
): readonly string[] => (held.get(member.id) ?? []).map((role) => role.key);

export const isEmployee = (
  held: ReadonlyMap<string, readonly HeldRole[]>,
  member: Member,
): boolean =>
  keysOf(held, member).includes('work-employee') ||
  (member.signIn?.employeeNumber ?? undefined) !== undefined;

/** Whether this person's roles were read (review 13 Dec L-1): an unread person is unknown, not bare. */
export const known = (held: BoardProps['held'], member: Member): boolean => held.has(member.id);

/** Employee, outside, or not known because their roles could not be read just now. */
export const typeOf = (
  held: BoardProps['held'],
  member: Member,
): 'employee' | 'outside' | 'unknown' => {
  if (isEmployee(held, member)) return 'employee';
  return known(held, member) ? 'outside' : 'unknown';
};

/** How many people on the page had their roles go unread. */
export const unreadCount = (props: Pick<BoardProps, 'members' | 'held'>): number =>
  props.members.filter((member) => !known(props.held, member)).length;

export const pageQuery = (page: number | undefined): string =>
  page === undefined || page <= 1 ? '' : `&page=${String(page)}`;

const invited = (member: Member): boolean =>
  member.status === 'invited' || member.signIn?.invitationPending === true;

export const matches = (who: Who, held: BoardProps['held'], member: Member): boolean => {
  if (who === 'employees') return isEmployee(held, member);
  if (who === 'outside') return typeOf(held, member) === 'outside';
  if (who === 'extra') return keysOf(held, member).some(isExtra);
  if (who === 'invited') return invited(member);
  return true;
};

export const AccessFigures = (props: BoardProps): ReactNode => {
  const { t, language, members, total, held } = props;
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
          href: `/access?who=extra&lang=${language}${pageQuery(props.page)}`,
        },
        {
          key: 'outside',
          label: t('admin.users.board.outside'),
          value: count((member) => typeOf(held, member) === 'outside'),
          href: `/access?who=outside&lang=${language}${pageQuery(props.page)}`,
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

const TypePill = ({
  t,
  type,
}: {
  readonly t: Translate;
  readonly type: ReturnType<typeof typeOf>;
}): ReactNode => (
  <Pill tone={type === 'outside' ? 'waiting' : 'neutral'}>{t(`admin.users.type.${type}`)}</Pill>
);

/** Said wherever counts are shown, so a short count is never read as the whole truth. */
export const UnreadNote = (props: Pick<BoardProps, 't' | 'members' | 'held'>): ReactNode => {
  const unread = unreadCount(props);
  return unread === 0 ? null : (
    <p role="status" className="text-sm text-[#8a5a00]">
      {props.t('admin.users.unread').replace('{count}', String(unread))}
    </p>
  );
};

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
                <TypePill t={t} type={typeOf(held, member)} />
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
