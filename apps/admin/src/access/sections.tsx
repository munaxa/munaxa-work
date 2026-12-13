import type { ReactNode } from 'react';
import { Badge, Section, TBody, TD, TH, THead, TR, Table } from '@munaxa/ui';

import { formatDate } from '../shell/format';
import { InlineAction } from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';
import { nameIn } from '../shell/session-profile';

import { giveRole, takeRole } from './actions';
import { isExtra, type HeldRole, type Member, type WorkRole } from './api';

/**
 * The Roles screens: who works here, and which Munaxa Work roles each of them holds.
 *
 * A role is offered with one button, Give or Take away, rather than a checkbox list saved at once:
 * Identity judges each change on its own (segregation of duties, the last administrator, a recent
 * sign-in), and a refusal belongs to the one change it refuses.
 */

const STATUS_TONE: Readonly<Record<string, 'success' | 'warning' | 'muted'>> = {
  active: 'success',
  suspended: 'warning',
  ended: 'muted',
  invited: 'muted',
};

export const memberName = (t: Translate, language: Language, member: Member): string =>
  (member.displayName === undefined ? undefined : nameIn(member.displayName, language)) ??
  member.signIn?.displayName ??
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

const RoleRow = ({
  t,
  language,
  role,
  held,
  membershipId,
  back,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly role: WorkRole;
  readonly held: HeldRole | undefined;
  readonly membershipId: string;
  readonly back: string;
}): ReactNode => (
  <li className="flex flex-wrap items-start justify-between gap-3 border-b border-border py-3 last:border-0">
    <div className="flex min-w-0 flex-col gap-1">
      <span className="font-medium">
        {role.name}{' '}
        {held === undefined ? null : <Badge tone="success">{t('admin.roles.held')}</Badge>}
      </span>
      {role.description === null ? null : (
        <span className="text-sm text-muted-foreground">{role.description}</span>
      )}
      {role.requiresMfa ? (
        <span className="text-xs text-muted-foreground">{t('admin.roles.needsMfa')}</span>
      ) : null}
      {held?.assignedAt === undefined ? null : (
        <span className="text-xs text-muted-foreground">
          {t('admin.roles.since')} <bdi>{formatDate(held.assignedAt, language)}</bdi>
        </span>
      )}
    </div>
    <InlineAction
      action={held === undefined ? giveRole : takeRole}
      back={back}
      fields={{ membershipId, roleKey: role.key }}
      label={t(held === undefined ? 'admin.roles.give' : 'admin.roles.take')}
      variant={held === undefined ? 'default' : 'outline'}
    />
  </li>
);

export const RolesSection = ({
  t,
  language,
  catalogue,
  held,
  membershipId,
  back,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly catalogue: readonly WorkRole[];
  readonly held: readonly HeldRole[];
  readonly membershipId: string;
  readonly back: string;
}): ReactNode => {
  const byKey = new Map(held.map((role) => [role.key, role] as const));
  const list = (roles: readonly WorkRole[]): ReactNode => (
    <ul className="flex flex-col">
      {roles.map((role) => (
        <RoleRow
          key={role.key}
          t={t}
          language={language}
          role={role}
          held={byKey.get(role.key)}
          membershipId={membershipId}
          back={back}
        />
      ))}
    </ul>
  );
  const extras = catalogue.filter((role) => isExtra(role.key));
  return (
    <>
      <Section title={t('admin.roles.rolesTitle')} description={t('admin.roles.rolesLead')}>
        {catalogue.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('admin.roles.noRoles')}</p>
        ) : (
          list(catalogue.filter((role) => !isExtra(role.key)))
        )}
      </Section>
      {extras.length === 0 ? null : (
        <Section title={t('admin.users.extras')} description={t('admin.users.extrasLead')}>
          {list(extras)}
        </Section>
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
