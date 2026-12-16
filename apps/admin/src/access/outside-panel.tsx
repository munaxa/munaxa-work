import type { ReactNode } from 'react';

import type { Language, Translate } from '../shell/locale';
import { StatusPill } from '../shell/page-parts';

import { shortRoleName, type MemberAccess, type WorkRole } from './api';
import { ADMINISTRATOR_ROLE, EMPLOYEE_ROLE } from './outside-rules';
import { EditNameButton, RemoveFromCompany, type OutsideWords } from './outside-person';

/**
 * Beside an outside person's card (owner, 16 Dec 2026): a name to add or edit, and "Remove from
 * company". An outside person signs in and may hold roles but has no job here, so Employees never
 * lists them and before this they showed "(no name on profile)" with nothing to do about it.
 *
 * Shown only when their roles were read and they hold no employee role, have no employee number and
 * no job; never on one's own page; never once they have left. Remove is not offered for an
 * administrator. The API checks all of this again, and Identity decides each role.
 */

export const NAME_PERMISSION = 'identity.profile.manage';
export const REMOVE_PERMISSION = 'identity.membership.manage';

/** Whether this member is an outside person, as far as the page can tell. */
export const isOutside = (access: MemberAccess): boolean => {
  if (access.held.kind !== 'ok') return false;
  if (access.held.value.roles.some((role) => role.key === EMPLOYEE_ROLE)) return false;
  if ((access.signIn?.employeeNumber ?? undefined) !== undefined) return false;
  return (access.jobs ?? []).length === 0;
};

const wordsOf = (t: Translate, name: string, roles: string): OutsideWords => {
  const k = (key: string): string => t(`admin.roles.outside.${key}`);
  return {
    addName: k('addName'),
    editName: k('editName'),
    nameLead: k('nameLead'),
    nameEn: k('nameEn'),
    nameAr: k('nameAr'),
    nameHint: k('nameHint'),
    saveName: k('saveName'),
    removeTitle: k('removeTitle'),
    removeLead: k('removeLead'),
    removeButton: k('removeButton'),
    removeQuestion: k('removeQuestion').replace('{name}', name),
    removeWithin: k('removeWithin'),
    removeRoles: roles === '' ? k('removeNoRoles') : k('removeRoles').replace('{roles}', roles),
    removeAccess: k('removeAccess'),
    removeElsewhere: k('removeElsewhere'),
    removeAgain: k('removeAgain'),
    reason: k('reason'),
    cancel: k('cancel'),
  };
};

const heldNames = (access: MemberAccess, language: Language): string => {
  if (access.held.kind !== 'ok' || access.catalogue.kind !== 'ok') return '';
  const catalogue: readonly WorkRole[] = access.catalogue.value.roles;
  return access.held.value.roles
    .map((held) => catalogue.find((role) => role.key === held.key))
    .filter((role): role is WorkRole => role !== undefined)
    .map((role) => shortRoleName(role))
    .join(language === 'ar' ? '، ' : ', ');
};

/** The member, when the panel is shown for them: an outside person, still here, not oneself. */
const shown = (access: MemberAccess, self: boolean): MemberAccess['member'] => {
  const member = access.member;
  if (member === undefined || self || member.status === 'ended') return undefined;
  return isOutside(access) ? member : undefined;
};

const holdsAdministrator = (access: MemberAccess): boolean =>
  access.held.kind === 'ok' &&
  access.held.value.roles.some((role) => role.key === ADMINISTRATOR_ROLE);

export const OutsidePanel = ({
  t,
  language,
  access,
  membershipId,
  title,
  back,
  self,
  canName,
  canRemove,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly access: MemberAccess;
  readonly membershipId: string;
  /** The name the page shows, for the pop-up's question. */
  readonly title: string;
  readonly back: string;
  readonly self: boolean;
  readonly canName: boolean;
  readonly canRemove: boolean;
}): ReactNode => {
  const member = shown(access, self);
  if (member === undefined) return null;
  const words = wordsOf(t, title, heldNames(access, language));
  const administrator = holdsAdministrator(access);
  const name = member.displayName ?? {};
  return (
    <>
      <div className="work-panel flex flex-col gap-3 rounded-2xl border border-border bg-card p-5 text-start">
        <div>
          <StatusPill tone="warning">{t('admin.roles.outside.badge')}</StatusPill>
        </div>
        {canName && !administrator ? (
          <EditNameButton
            words={words}
            membershipId={membershipId}
            back={back}
            named={member.displayName !== undefined}
            nameEn={name.en ?? ''}
            nameAr={name.ar ?? ''}
          />
        ) : null}
        <p className="rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">
          {t('admin.roles.outside.note')}
        </p>
      </div>
      {canRemove && !administrator ? (
        <RemoveFromCompany
          words={words}
          membershipId={membershipId}
          back={back}
          language={language}
        />
      ) : null}
    </>
  );
};
