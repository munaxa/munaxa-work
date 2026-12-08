/**
 * The Work permissions a session may use only after a second factor (H-5, ADR-0081).
 *
 * **What is sensitive.** Whatever a stolen password could use to do lasting harm to people other
 * than its holder: pay, payroll, documents, discipline, national identifiers and the rest of a
 * person's private record, offers, leave reasons (close to health data), salary letters, the
 * organisation-wide performance and talent picture, every bulk export or import, approval routing,
 * and who may do anything in the organisation. A person's own records (`-own`, `-about-self`) and a
 * manager's own team (`-team`) are not: the holder is the person, or the person's manager.
 *
 * **Why Work decides it and Identity only enforces enrolment.** Identity asks for a second factor at
 * sign-in for the roles it is told are privileged (`MFA_PRIVILEGED_ROLES`), but a role is
 * Identity's word and a permission is Work's. A role edited to carry payroll without being listed
 * as privileged would otherwise reach payroll on a password alone. Work therefore withholds these
 * names from any session whose token does not say `mfa: true`, whatever role conferred them.
 *
 * **A rule, not a list.** Three kinds of rule, in this order: a person's own or team scope is never
 * sensitive; every export and import is; and a whole module, or named areas of one, are. The spec
 * applies it to the whole catalogue, so a permission added later to a sensitive module or area, or
 * any new export, is withheld from the day it is declared. Identity's privileged-role list is
 * checked against the same answer (`artifacts/work-mfa-sensitive-permissions.json` there).
 */

/** A person's own record, or their own team's: never sensitive, whatever the module. */
const SELF_OR_TEAM = /-(own|about-self|team)$/;

/** Moving data in or out in bulk: always sensitive, whatever the module. */
const BULK = /\.(export|import)$/;

/** Modules sensitive in full, except their own configuration catalogues. */
const SENSITIVE_MODULES: ReadonlySet<string> = new Set([
  'compensation',
  'payroll',
  // Loans and advances: what an employee owes (8 Dec 2026). Their own stays `-own`.
  'loans',
  'document',
  'relations',
]);
const CONFIGURATION_READS: ReadonlySet<string> = new Set([
  'document.type.read',
  'relations.category.read',
  'relations.ladder.read',
]);

/**
 * Named areas of the other modules, as `module.area` (the area and everything under it) or an exact
 * permission. `people` is the other way round: everything but the plain record, tags, capabilities
 * and preferences is private, so its exceptions are listed instead.
 */
const SENSITIVE_AREAS: ReadonlySet<string> = new Set([
  'identity.membership.manage',
  'identity.employee-login.manage',
  'identity.user.manage',
  'identity.invitation.manage',
  'identity.approval-cover.manage',
  'identity.delegation.manage',
  'identity.employment-link.manage',
  'identity.portal.manage',
  'leave.read',
  'leave.approve',
  // The company doctor's step reads the employee's own note on sick leave: health information.
  'leave.approve-medical',
  'letter.include-salary',
  'recruitment.offer',
  'workflow.definition.manage',
  'workflow.group.manage',
  'performance.review.read-all',
  'performance.talent',
  'performance.calibrate',
]);
const PEOPLE_NOT_SENSITIVE: ReadonlySet<string> = new Set([
  'people.person.read',
  'people.person.manage',
  'people.tag',
  'people.capability',
  'people.preference',
]);

/** `a.b.c` and its ancestors `a.b`, `a` : the names a rule may be written against. */
const prefixesOf = (permission: string): readonly string[] => {
  const parts = permission.split('.');
  return parts.map((_, index) => parts.slice(0, index + 1).join('.'));
};

/** True when `permission` needs a session that passed a second factor. */
export const isMfaSensitive = (permission: string): boolean => {
  if (SELF_OR_TEAM.test(permission)) return false;
  if (BULK.test(permission)) return true;
  const prefixes = prefixesOf(permission);
  const module = prefixes[0] ?? '';
  if (SENSITIVE_MODULES.has(module)) return !CONFIGURATION_READS.has(permission);
  if (module === 'people') return !prefixes.some((prefix) => PEOPLE_NOT_SENSITIVE.has(prefix));
  return prefixes.some((prefix) => SENSITIVE_AREAS.has(prefix));
};

export interface GrantsForSession {
  /** What the request may use. */
  readonly usable: ReadonlySet<string>;
  /** What the person holds but this session may not use until it passes a second factor. */
  readonly withheld: ReadonlySet<string>;
}

/**
 * Splits a principal's Work grants into what this session may use and what it must sign in again
 * with a second factor to use. With the requirement off (a laptop only; refused in production by
 * configuration), or for a session that passed a second factor, nothing is withheld.
 */
export const grantsForSession = (
  grants: Iterable<string>,
  session: { readonly mfaSatisfied?: boolean; readonly requirement: 'required' | 'off' },
): GrantsForSession => {
  const usable = new Set<string>();
  const withheld = new Set<string>();
  const enforce = session.requirement === 'required' && session.mfaSatisfied !== true;

  for (const permission of grants) {
    (enforce && isMfaSensitive(permission) ? withheld : usable).add(permission);
  }
  return { usable, withheld };
};

/** The request field the tenant middleware leaves for the error filter. Read, never trusted. */
export interface MfaWithheldRequest {
  mfaWithheld?: ReadonlySet<string>;
}
