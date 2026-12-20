import type { ReactNode } from 'react';
import { Badge, TBody, TD, TH, THead, TR, Table } from '@munaxa/ui';

import { formatDate } from '../shell/format';
import type { Language, Translate } from '../shell/locale';
import { Panel, StatusPill } from '../shell/page-parts';
import { nameIn } from '../shell/session-profile';
import { UiIcon } from '../shell/ui-icons';

import { giveRole, takeRole } from './actions';
import { isExtra, type HeldRole, type Member, type WorkRole } from './api';
import { AREA_ORDER, areaOf, iconOf, roleFull, roleLine, roleName } from './role-catalogue';
import { RoleSwitch } from './role-switch';

/**
 * The Roles screens: who works here, and which Munaxa Work roles each of them holds.
 *
 * A role is offered with its own switch rather than a checkbox list saved at once: Identity judges
 * each change on its own (segregation of duties, the last administrator, a recent
 * sign-in), and a refusal belongs to the one change it refuses.
 */

const STATUS_TONE: Readonly<Record<string, 'success' | 'warning' | 'muted'>> = {
  active: 'success',
  suspended: 'warning',
  ended: 'muted',
  invited: 'muted',
};

/**
 * The name on the profile, else the name they signed up with, else the address or number they
 * sign in with (owner test, 20 Dec 2026: outside people showed "(no name on profile)").
 */
export const memberName = (t: Translate, language: Language, member: Member): string =>
  (member.displayName === undefined ? undefined : nameIn(member.displayName, language)) ||
  member.signIn?.displayName ||
  member.signIn?.email ||
  member.signIn?.employeeNumber ||
  t('admin.roles.unnamed');

/** The address a member signs in with, and whether their invitation is still unused. */
const SignInCell = ({
  t,
  member,
}: {
  readonly t: Translate;
  readonly member: Member;
}): ReactNode => (
  <TD>
    <bdi dir="ltr" className="font-mono text-xs">
      {member.signIn?.email ?? member.signIn?.employeeNumber ?? '—'}
    </bdi>
    {member.signIn?.invitationPending === true ? (
      <>
        {' '}
        <Badge tone="warning">{t('admin.login.state.pending')}</Badge>
      </>
    ) : null}
  </TD>
);

export const MembersTable = ({
  t,
  language,
  members,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly members: readonly Member[];
}): ReactNode =>
  members.length === 0 ? (
    <p className="text-sm text-muted-foreground">{t('admin.roles.noMembers')}</p>
  ) : (
    <Table>
      <THead>
        <TR>
          <TH>{t('admin.roles.member')}</TH>
          <TH>{t('admin.roles.email')}</TH>
          <TH>{t('admin.roles.jobTitle')}</TH>
          <TH>{t('admin.roles.status')}</TH>
          <TH>{t('admin.roles.joined')}</TH>
        </TR>
      </THead>
      <TBody>
        {members.map((member) => (
          <TR key={member.id}>
            <TD>
              <a
                className="underline underline-offset-4"
                href={`/access/${member.id}?lang=${language}`}
              >
                {memberName(t, language, member)}
              </a>
            </TD>
            <SignInCell t={t} member={member} />
            <TD>
              {member.jobTitle === undefined ? '—' : (nameIn(member.jobTitle, language) ?? '—')}
            </TD>
            <TD>
              <Badge tone={STATUS_TONE[member.status] ?? 'muted'}>
                {t(`admin.roles.memberStatus.${member.status}`)}
              </Badge>
            </TD>
            <TD>
              <bdi>
                {member.joinedAt === undefined ? '—' : formatDate(member.joinedAt, language)}
              </bdi>
            </TD>
          </TR>
        ))}
      </TBody>
    </Table>
  );

/** "Has 2 of 9": how many of these roles the person holds. */
const countLine = (t: Translate, held: number, total: number): string =>
  t('admin.roles.hasCount').replace('{held}', String(held)).replace('{total}', String(total));

interface RowProps {
  readonly t: Translate;
  readonly language: Language;
  readonly role: WorkRole;
  readonly held: HeldRole | undefined;
  readonly membershipId: string;
  readonly memberLabel: string;
  readonly back: string;
}

/** What the role lets them do, in full, behind "More": a native disclosure, no script. */
const MoreText = ({ t, role }: Pick<RowProps, 't' | 'role'>): ReactNode => {
  const full = roleFull(t, role);
  if (full === undefined && !role.requiresMfa) return null;
  return (
    <details className="group mt-1 text-sm">
      <summary className="inline cursor-pointer list-none font-semibold text-[#5b1a2b] marker:hidden dark:text-[#e9a8c4]">
        <span className="group-open:hidden">{t('admin.roles.more')}</span>
        <span className="hidden group-open:inline">{t('admin.roles.less')}</span>
      </summary>
      <div className="mt-2 rounded-xl bg-muted/50 p-3 text-xs leading-relaxed text-foreground/80">
        {full === undefined ? null : <p>{full}</p>}
        {role.requiresMfa ? (
          <p className="mt-2 text-amber-800 dark:text-amber-300">{t('admin.roles.needsMfa')}</p>
        ) : null}
      </div>
    </details>
  );
};

/** The role's name, whether it needs two-step, and since when they hold it. */
const RoleTitle = ({
  t,
  language,
  role,
  held,
  name,
}: Pick<RowProps, 't' | 'language' | 'role' | 'held'> & { readonly name: string }): ReactNode => (
  <span className="flex flex-wrap items-center gap-2 font-semibold">
    {name}
    {role.requiresMfa ? (
      <span className="rounded-full border border-border bg-card px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-muted-foreground">
        {t('admin.roles.twoStep')}
      </span>
    ) : null}
    {held === undefined ? null : (
      <StatusPill tone="success">
        {held.assignedAt === undefined
          ? t('admin.roles.held')
          : `${t('admin.roles.since')} ${formatDate(held.assignedAt, language)}`}
      </StatusPill>
    )}
  </span>
);

const RoleRow = ({
  t,
  language,
  role,
  held,
  membershipId,
  memberLabel,
  back,
}: RowProps): ReactNode => {
  const name = roleName(t, role);
  const line = roleLine(t, role);
  const on = held !== undefined;
  return (
    <li
      className={`grid grid-cols-[2.5rem_1fr_auto] items-start gap-3 border-t border-border py-3 ${on ? 'bg-gradient-to-r from-[#5b1a2b]/[0.05] to-transparent rtl:bg-gradient-to-l' : ''}`}
    >
      <span
        aria-hidden="true"
        className="work-tone-rose grid size-10 place-items-center rounded-xl text-[var(--work-ink)]"
      >
        <UiIcon name={iconOf(role)} size={18} />
      </span>
      <div className="flex min-w-0 flex-col">
        <RoleTitle t={t} language={language} role={role} held={held} name={name} />
        {line === undefined ? null : <span className="text-sm text-muted-foreground">{line}</span>}
        <MoreText t={t} role={role} />
      </div>
      <span className="pt-2">
        <RoleSwitch
          give={giveRole}
          take={takeRole}
          fields={{ back, membershipId, roleKey: role.key }}
          held={on}
          label={`${t(on ? 'admin.roles.take' : 'admin.roles.give')}: ${name}`}
          confirmTitle={t('admin.roles.takeTitle')
            .replace('{role}', name)
            .replace('{name}', memberLabel)}
          confirmMessage={t('admin.roles.takeMessage')}
          confirm={t('admin.roles.take')}
          cancel={t('admin.roles.cancel')}
        />
      </span>
    </li>
  );
};

interface SectionProps {
  readonly t: Translate;
  readonly language: Language;
  readonly catalogue: readonly WorkRole[];
  readonly held: readonly HeldRole[];
  readonly membershipId: string;
  readonly memberLabel: string;
  readonly back: string;
}

/** The roles they hold now, named at the top of the box. */
const HeldChips = ({
  t,
  roles,
}: {
  readonly t: Translate;
  readonly roles: readonly WorkRole[];
}): ReactNode =>
  roles.length === 0 ? null : (
    <ul className="flex flex-wrap gap-2" aria-label={t('admin.roles.heldNow')}>
      {roles.map((role) => (
        <li
          key={role.key}
          className="work-tone-rose inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold text-[var(--work-ink)]"
        >
          <UiIcon name={iconOf(role)} size={14} />
          {roleName(t, role)}
        </li>
      ))}
    </ul>
  );

/** One box of roles, grouped by area when asked; the count of those held beside the title. */
const RoleBox = ({
  props,
  roles,
  title,
  lead,
  icon,
  grouped,
}: {
  readonly props: SectionProps;
  readonly roles: readonly WorkRole[];
  readonly title: string;
  readonly lead: string;
  readonly icon: 'listChecks' | 'plus';
  readonly grouped: boolean;
}): ReactNode => {
  const { t } = props;
  const byKey = new Map(props.held.map((role) => [role.key, role] as const));
  const heldHere = roles.filter((role) => byKey.has(role.key));
  const row = (role: WorkRole): ReactNode => (
    <RoleRow key={role.key} {...props} role={role} held={byKey.get(role.key)} />
  );
  const areas = AREA_ORDER.map((area) => ({
    area,
    roles: roles.filter((role) => areaOf(role) === area),
  })).filter((group) => group.roles.length > 0);
  return (
    <Panel
      icon={icon}
      title={title}
      actions={
        <span className="text-sm text-muted-foreground">
          {countLine(t, heldHere.length, roles.length)}
        </span>
      }
    >
      <p className="-mt-2 text-sm text-muted-foreground">{lead}</p>
      {grouped ? <HeldChips t={t} roles={heldHere} /> : null}
      {grouped ? (
        areas.map((group) => (
          <div key={group.area}>
            <h3 className="pt-2 pb-1.5 text-xs font-bold tracking-wide text-muted-foreground uppercase rtl:tracking-normal">
              {t(`admin.roles.area.${group.area}`)}
            </h3>
            <ul className="flex flex-col">{group.roles.map(row)}</ul>
          </div>
        ))
      ) : (
        <ul className="flex flex-col">{roles.map(row)}</ul>
      )}
    </Panel>
  );
};

/**
 * A person's Munaxa Work roles (owner pick 16 Dec 2026, design A "switch list"): the roles grouped
 * by area with an on/off switch each, the ones they hold named at the top, and the extra
 * permissions in a box of their own below.
 */
export const RolesSection = (props: SectionProps): ReactNode => {
  const { t, catalogue } = props;
  if (catalogue.length === 0) {
    return (
      <Panel icon="listChecks" title={t('admin.roles.rolesTitle')}>
        <p className="text-sm text-muted-foreground">{t('admin.roles.noRoles')}</p>
      </Panel>
    );
  }
  const roles = catalogue.filter((role) => !isExtra(role.key));
  const extras = catalogue.filter((role) => isExtra(role.key));
  return (
    <>
      {roles.length === 0 ? null : (
        <RoleBox
          props={props}
          roles={roles}
          title={t('admin.roles.rolesTitle')}
          lead={t('admin.roles.rolesLead')}
          icon="listChecks"
          grouped
        />
      )}
      {extras.length === 0 ? null : (
        <RoleBox
          props={props}
          roles={extras}
          title={t('admin.users.extras')}
          lead={t('admin.users.extrasLead')}
          icon="plus"
          grouped={false}
        />
      )}
    </>
  );
};

/** Role administration is not switched on for this deployment yet: a plain statement, not a fault. */
export const NotSetUp = ({ t }: { readonly t: Translate }): ReactNode => (
  <section role="status" className="mx-auto flex max-w-2xl flex-col gap-2 p-8">
    <h2 className="text-lg font-medium">{t('admin.roles.notSetUpTitle')}</h2>
    <p className="text-sm leading-relaxed opacity-80">{t('admin.roles.notSetUpDetail')}</p>
  </section>
);
