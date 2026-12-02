# ADR-0083 — Staff sign in with their organisation and employment number, and a login may have no email address

**Status** Accepted by implementation (owner request and decision of 2 Dec 2026)
**Date** 2026-12-02
**Author** Munaxa Work engineering
**Approval** Pending an independent security review: this change adds a password-setting path
**Refines** [ADR-0082](0082-an-administrator-adds-an-employee-login-through-work.md)
**Relates to** munaxa-identity ADR-0015, `docs/runbooks/organisation-roles.md` ("Employee numbers"),
`docs/runbooks/native-sign-in.md`

## Context

Owner request (2 Dec 2026): "the employee should log in to the application or mobile via their
employment number which is connected to their email, work or personal, because not all workplaces
have emails; the employee can enter his organization, then employment number and password."

Owner decision (2 Dec 2026): a person with no email gets their first or a new password through **a
one-time setup code from their administrator** (3 days, used once); they choose the password
themselves, and the administrator never sets or sees it.

## Decision

1. **The employment number is the sign-in number.** Work already gives every job a number
   (`EMP-YYYY-NNNNNN`). A login with no address is added with the job's number; a login with an
   address gets it only when an administrator asks (decision 4). Identity keeps numbers unique per
   organisation (`409 work.employee_number_taken`). Numbers follow each other, so they are not
   given to everyone by default (security review M-2): every number is one more sign-in name a
   stranger can try, and Identity pauses a number after a few wrong passwords without touching
   the address.
2. **The address is optional.** `POST /identity/employee-logins` without `email` adds a login with no
   address (`login: "without-email"`): nothing is emailed, and the job's number is the only way in.
   A retry answers the same login.
3. **The setup code.** `POST /identity/members/{membershipId}/setup-code` asks Identity, as the
   administrator, for an 8-digit code (`Cache-Control: no-store`; Work never stores or logs it). Identity
   decides: second factor and a recent sign-in, only a login with no address, never your own, never
   an administrator or privileged holder, 100 a day per company. The admin screen shows the code once,
   with the organisation and number to type, on a card that is gone after the next page.
4. **Older logins get the number too.** `POST /identity/employments/{employmentId}/login/employee-number`
   asks Identity to give the job's login the job's number ("Let them sign in with the employment
   number" on the job card).
5. **The mobile app** offers "Sign in with your employee number" (organisation, number, password,
   remembered on the phone, not secret) and "First time, or have a setup code from your manager?".
   After the first sign-in the organisation is kept like a connection setting: the screen shows it
   as one line with "Change" and asks only for the number and password (owner request, 2 Dec 2026).
   The password and the reset token stay in memory only.

## Consequences

- Staff without email can be added, sign in and set their own password without an engineer.
- A person with no address who forgets their password asks an administrator for a new code.
- An administrator's own forgotten password still goes by email or Munaxa support.
- School staff are unchanged.

## Alternatives considered

- **Administrator types a temporary password:** the administrator would know it; the owner chose the
  setup code.
- **A separate number field typed by the administrator:** two numbers for one job to keep in step;
  the employment number already exists and is unique here.

## Addendum (2 Dec 2026): HR gives employee logins (walkthrough F5)

The walkthrough found that only the organisation administrator could give a new hire a login. A new
sensitive permission, `identity.employee-login.manage`, now guards "Add employee login" and
resending and withdrawing its invitation (the API routes and the
Work commands `identity.add-employee-login`, `identity.withdraw-employee-login` and the
`identity.account-membership` query). The production roles give it to `work-hr-admin` and
`work-hr-officer`; `work-org-admin` holds it through the identity module. Resetting two-step
sign-in, member lifecycle and roles stay behind `identity.membership.manage`. Identity (its
ADR-0016) holds a caller without the administration grant to `work-employee` and to accounts
holding nothing else. After the security review (H-1, M-1, L-3), somebody without
`identity.membership.manage` may invite only an address already on the person's HR record
(`403 work.login_email_not_on_record`), and "use the employment number" and the two-step reset
stay with `identity.membership.manage`. By the owner's decisions of 2 Dec 2026 an HR officer also
gives the setup code for a login holding only `work-employee`, and Identity emails the
organisation's administrators every login and code an HR officer gives (who, to whom, and the
job's employment number, which Work sends as `job`). The admin screen follows the same split.
