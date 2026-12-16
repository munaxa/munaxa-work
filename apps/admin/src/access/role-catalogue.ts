import type { Translate } from '../shell/locale';
import type { UiIconName } from '../shell/ui-icons';

import { isExtra, shortRoleName, type WorkRole } from './api';

/**
 * How a person's roles page lays the roles out (owner pick 16 Dec 2026, design A "switch list"):
 * grouped by area, each with a short name and one line in the reader's language, and the full
 * description behind "More".
 *
 * Identity owns the roles and their English text; the short names and lines here only say the same
 * thing in fewer words, in English and Arabic. A role Identity adds later that this list does not
 * know yet still shows, under "Other", with Identity's own name and the first sentence of its
 * description, so nothing is ever hidden from the administrator.
 */

export type RoleArea = 'company' | 'hr' | 'pay' | 'daily' | 'other';

export const AREA_ORDER: readonly RoleArea[] = ['company', 'hr', 'pay', 'daily', 'other'];

const KNOWN: Readonly<Record<string, { readonly area: RoleArea; readonly icon: UiIconName }>> = {
  'work-org-admin': { area: 'company', icon: 'building' },
  'work-hr-admin': { area: 'hr', icon: 'idCard' },
  'work-hr-officer': { area: 'hr', icon: 'clipboardCheck' },
  'work-payroll-admin': { area: 'pay', icon: 'layers' },
  'work-payroll-approver': { area: 'pay', icon: 'circleCheck' },
  'work-salary-viewer': { area: 'pay', icon: 'info' },
  'work-manager': { area: 'daily', icon: 'users' },
  'work-company-doctor': { area: 'daily', icon: 'heartPulse' },
  'work-employee': { area: 'daily', icon: 'fileUser' },
  'work-extra-letters': { area: 'other', icon: 'tag' },
  'work-extra-assets': { area: 'other', icon: 'briefcase' },
  'work-extra-announcements': { area: 'other', icon: 'bell' },
  'work-extra-punch-fixes': { area: 'other', icon: 'clock' },
};

export const areaOf = (role: WorkRole): RoleArea => KNOWN[role.key]?.area ?? 'other';

export const iconOf = (role: WorkRole): UiIconName =>
  KNOWN[role.key]?.icon ?? (isExtra(role.key) ? 'plus' : 'grid');

/** A catalogue text for this role, or undefined when the catalogue has none (an unknown role). */
const textFor = (t: Translate, role: WorkRole, part: string): string | undefined => {
  const key = `admin.roles.catalogue.${role.key}.${part}`;
  const text = t(key);
  return text === key ? undefined : text;
};

/** The first sentence of Identity's description, for a role the catalogue does not know. */
const firstSentence = (text: string | null): string | undefined => {
  if (text === null || text.trim() === '') return undefined;
  const match = /^(.+?[.:])(\s|$)/u.exec(text.trim());
  return match?.[1] ?? text.trim();
};

export const roleName = (t: Translate, role: WorkRole): string =>
  textFor(t, role, 'name') ?? shortRoleName(role);

export const roleLine = (t: Translate, role: WorkRole): string | undefined =>
  textFor(t, role, 'line') ?? firstSentence(role.description);

/**
 * The whole description: the reader's language when the catalogue has it, else Identity's own text,
 * which stays the one that decides what the role holds.
 */
export const roleFull = (t: Translate, role: WorkRole): string | undefined =>
  textFor(t, role, 'full') ?? role.description ?? undefined;
