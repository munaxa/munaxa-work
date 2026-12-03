# ADR-0088 — Salaries are seen only with the salary role

**Status** Accepted by implementation (owner request of 3 Dec 2026)
**Date** 2026-12-03
**Author** Munaxa Work engineering
**Approval** Owner, 3 Dec 2026: "I want the salary in all application have a special role that no
one can view unless he have this role, even the HR manager if he have not this role he cant view
the salaries". Independent security review before merge. Companion: Identity ADR-0017.

## Context

Salaries were visible to every role that held a pay permission: the HR administrator
(`compensation.read`, `payroll.read`, `payroll.read-result`, `letter.include-salary`, offers), the
payroll administrator and the payroll approver. The owner wants one dedicated role to be the only
way to see a salary anywhere in Work, whatever else a person holds.

## Decision

1. **A new permission, `compensation.salary.read`** (`work:compensation:salary:read`), held by
   one new production role in Identity, **`work-salary-viewer`** ("Munaxa Work - salary viewer"),
   and by no other production role.
2. **Pay permissions need it beside them.** When a session's grants are decided (the tenant
   middleware and the invitation acceptance, both through `withSalaryRule` in
   `apps/api/src/identity/salary-permissions.ts`), every pay permission is dropped unless
   `compensation.salary.read` is held too. Pay permissions are a rule, not a list:
   - every Compensation and Payroll permission,
   - `letter.include-salary` (a salary certificate prints the figure),
   - `recruitment.offer.*` (an offer carries the proposed salary),
   - except a person's own (`-own`).
3. **Dropped, not hidden.** The API refuses (403) as if the role had never conferred them,
   `GET /session/me` does not list them, and so every screen that checks grants hides the pay
   parts: the Compensation and Payroll menu entries, the compensation section of a person's page,
   and the pay step of the New employee screen (shown only with `compensation.manage`).
4. **Two-step.** The salary permission is MFA-sensitive like the rest of Compensation, so the new
   role is privileged in Identity. A person who holds the salary role but signed in without the
   second factor has the pay grants withheld with it, and the refusal sends them to two-step. A
   person without the role is never told that two-step would show them pay.

## What stays the same

- **An employee always sees their own payslip and compensation** (`payroll.read-own`,
  `compensation.read-own`). The owner asked about seeing "the salaries" of the company; a person's
  own pay is theirs.
- **Module collaboration under a bounded service grant** (Payroll reading Compensation to calculate,
  a salary certificate resolving its figure) is unaffected: the person already passed the rule for
  the operation that opened the grant.
- The existing roles keep their pay permissions, so giving someone the salary role restores exactly
  what their job role allowed before, no more. The salary role alone opens nothing.

## Consequences

- A payroll administrator or payroll approver needs the salary role too before any pay screen opens.
  An HR administrator without it keeps every HR screen but sees no pay, payroll, salary letter or
  offer.
- Roles must be re-seeded at the next deploy (`db:seed-work-roles`) and the salary role given to the
  people who should see salaries. In Testing the two pay personas carry the salary permission, so
  the Munaxa Group administrator, who holds all eight personas, still sees salaries.

## Alternatives considered

- **Take the pay permissions out of the HR and payroll roles and put them in the salary role.**
  Rejected: the salary role would then also confer approving and preparing pay, mixing the
  separation of duties the payroll roles and the 2 Dec payroll security review rely on.
- **Redact the figures in each response.** Rejected: every pay screen, export and letter would need
  its own redaction, and one forgotten field is a leak. Dropping the permission is one check.
