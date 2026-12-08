import type { GrantsForSession } from './mfa-sensitive-permissions.js';

/**
 * Salaries are seen only by people who hold the salary role (owner decision, 3 Dec 2026, ADR-0088).
 *
 * **The rule.** Every permission that shows or changes somebody else's pay is usable only by a
 * session that also holds `compensation.salary.read`. Without it, those permissions are dropped
 * from the session as if no role had conferred them, so the API refuses the request, `GET
 * /session/me` does not list them and every screen hides what it would otherwise show. It does not
 * matter which role conferred them: an HR manager holding `compensation.read` through the HR
 * administrator role sees no salary until they are also given the salary role.
 *
 * **What counts as pay.** All of Compensation, Payroll and Loans, a salary letter
 * (`letter.include-salary`) and a job offer (`recruitment.offer.*`, which carries the proposed
 * salary). Loans count because a loan's monthly repayments come from payroll results: when the
 * Art. 47 limit or net pay cuts an instalment, the amount taken shows the pay (security review
 * M-1, 8 Dec 2026).
 *
 * **What does not.** A person's own pay (`-own`): an employee always sees their own payslip and
 * compensation, which is theirs and not "a salary in the company". A module reading pay inside
 * another under a bounded service grant (Payroll calculating from Compensation, a salary certificate
 * resolving its figure) is unaffected, because the person already passed this rule for the
 * operation that opened the grant.
 *
 * **A rule, not a list**, for the same reason as the second-factor rule beside it: a permission added
 * later to Compensation or Payroll is covered from the day it is declared.
 */

/** The permission the salary role carries. */
export const SALARY_VIEW = 'compensation.salary.read';

const PAY_MODULES: ReadonlySet<string> = new Set(['compensation', 'payroll', 'loans']);
const OWN = /-own$/;

/** True when `permission` shows or changes somebody else's pay, so needs the salary role beside it. */
export const isSalaryBearing = (permission: string): boolean => {
  if (permission === SALARY_VIEW) return false;
  if (OWN.test(permission)) return false;
  const module = permission.split('.')[0] ?? '';
  if (PAY_MODULES.has(module)) return true;
  if (permission === 'letter.include-salary') return true;
  return permission === 'recruitment.offer' || permission.startsWith('recruitment.offer.');
};

/**
 * A session's grants with the salary rule applied: the pay permissions leave `usable` unless
 * `SALARY_VIEW` is usable too. A person who holds the salary role but has not passed the second
 * factor yet has the pay grants withheld alongside it, so a refusal still says "use two-step
 * verification"; anybody else simply does not hold them, and nothing says they once did.
 *
 * Both places a session's grants are decided (the tenant middleware and the invitation acceptance)
 * call this straight after `grantsForSession`.
 */
export const withSalaryRule = (session: GrantsForSession): GrantsForSession => {
  if (session.usable.has(SALARY_VIEW)) return session;
  const roleWaitingOnTwoStep = session.withheld.has(SALARY_VIEW);
  const usable = new Set<string>();
  const withheld = new Set<string>();
  for (const permission of session.usable) {
    if (!isSalaryBearing(permission)) usable.add(permission);
    else if (roleWaitingOnTwoStep) withheld.add(permission);
  }
  for (const permission of session.withheld) {
    if (roleWaitingOnTwoStep || !isSalaryBearing(permission)) withheld.add(permission);
  }
  return { usable, withheld };
};
