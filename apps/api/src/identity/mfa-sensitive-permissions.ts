/**
 * The Work permissions a session may use only after a second factor (H-5, ADR-0081).
 *
 * **What is sensitive.** Whatever reaches a person's national identifiers and sensitive record,
 * their pay and the payroll, their documents, or who may do anything in the organisation: the
 * permissions whose misuse by somebody holding a stolen password does lasting harm to people
 * other than the holder. A person's own payslip, pay and documents (`-own`) are not, because the
 * holder is the person they describe.
 *
 * **Why Work decides it and Identity only enforces enrolment.** Identity asks for a second factor at
 * sign-in for the roles it is told are privileged (`MFA_PRIVILEGED_ROLES`), but a role is
 * Identity's word and a permission is Work's. A role edited to carry payroll without being listed
 * as privileged would otherwise reach payroll on a password alone. Work therefore withholds these
 * names from any session whose token does not say `mfa: true`, whatever role conferred them.
 *
 * **Exact names, by rule.** The rule is applied to the declared catalogue at start-up by the spec,
 * so a new permission in a sensitive module is withheld by default and the list never goes stale.
 */

const SENSITIVE_MODULES: readonly string[] = ['compensation.', 'payroll.', 'document.'];

/** Within a sensitive module, what remains usable on a password alone. */
const NOT_SENSITIVE_IN_MODULE: ReadonlySet<string> = new Set([
  'compensation.read-own',
  'payroll.read-own',
  'document.read-own',
  'document.type.read',
]);

/** Outside those modules, one by one. */
const SENSITIVE_PERMISSIONS: ReadonlySet<string> = new Set([
  'people.export',
  'people.import',
  'people.person.read-sensitive',
  'people.identifier.read',
  'people.identifier.read-value',
  'people.identifier.manage',
  'identity.membership.manage',
  'identity.user.manage',
  'identity.invitation.manage',
  'identity.delegation.manage',
  'identity.employment-link.manage',
  'identity.portal.manage',
]);

/** True when `permission` needs a session that passed a second factor. */
export const isMfaSensitive = (permission: string): boolean => {
  if (SENSITIVE_PERMISSIONS.has(permission)) return true;
  if (NOT_SENSITIVE_IN_MODULE.has(permission)) return false;
  return SENSITIVE_MODULES.some((module) => permission.startsWith(module));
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
