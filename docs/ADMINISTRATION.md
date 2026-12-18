# Administrator guide

How to operate Munaxa Work: who can do what, how people get in, and what to check when something
looks wrong.

---

## Getting somebody into the product

There are three routes. For an employee whose employment is already recorded, use the first: it
is the one screen that does the whole job.

**An employee who needs a login.** Add their login from the employment (below, "Adding an
employee's login"). Munaxa creates or links their sign-in in your organisation, emails them a link
to choose their own password, and makes them a member linked to that employment with the employee
portal open. Nobody, including you, chooses or sees their password.

**Somebody without a recorded employment.** Invite them by email address.

```
POST /api/v1/identity/invitations
{ "email": "sara.haddad@example.com", "portals": ["employee", "manager"] }
```

They sign in to Munaxa (with an account in your organisation) and accept:

```
POST /api/v1/identity/invitations/{invitationId}/acceptance
```

Acceptance works for somebody who is not a member yet: the organisation is the one their sign-in
belongs to, never one the request names, and an invitation of another organisation is "not found".
The address they accept with is the one Munaxa **checked** (a used invitation or reset link, an
operator's confirmation, or company sign-in); an account whose address nobody has checked is refused
with `401 work.email_not_verified`. Munaxa Work learns who they are from the account Identity
vouched for, never from the link, and the checked address must be the address you invited.

Invitations lapse after `INVITATION_VALIDITY_DAYS` (14 by default). Only one can be open per
address per organization; inviting somebody again while one is open is refused, so resend rather
than reissue.

**They already have a Munaxa account in your organisation and you know its identifier.** Admit
them directly.

```
POST /api/v1/identity/members
{ "platformUserId": "…" }
```

Work asks Identity about the identifier first, as you, in your organisation. An identifier Identity
does not know there, knows as disabled, or that is not identifier-shaped is the same
`422 work.platform_account_unknown`, so the answer says nothing about other organisations. Two
requests admitting the same person at once: the second is `409 work.member_conflict`, never a 500.

The same call readmits somebody who previously left. It is the same person and the same
membership record, revived — not a second identity, which is what you would otherwise be forced
to create for a rehire.

### Adding an employee's login

Contract for the admin screen (walkthrough C-1, [ADR-0082](adr/0082-an-administrator-adds-an-employee-login-through-work.md)).
Writes need `identity.employee-login.manage` (walkthrough F5, 2 Dec 2026: held by the organisation
administrator, the HR administrator and the HR officer), which is sensitive, so a session with a
second factor (`403 work.mfa_required` otherwise). Reads need `identity.membership.read`. Identity
holds somebody who gives logins without administering members (no `identity.membership.manage`) to
the `work-employee` role and to unused accounts that hold no other role in the organisation (`403`
otherwise), and keeps the role routes and the two-step reset for member administrators. Without
`identity.membership.manage`, Work invites only an address already on the person's record
(`403 work.login_email_not_on_record`). They may give a setup code (below) for a login that holds
only `work-employee`; "use the employment number" stays with `identity.membership.manage`.
Identity emails the organisation's administrators every login and setup code given by somebody
who does not administer members: who gave it, to which address or number, and the job's
employment number (owner decisions of 2 Dec 2026). Every call forwards your
own sign-in to Identity, which decides again as you, in your organisation, and audits it; Work
records `work.employee_login` with the outcome and the correlation id it sent to Identity.

| Method and path | Body or query | Success |
| --- | --- | --- |
| `POST /api/v1/identity/employee-logins` | `{ "employmentId", "email"?, "displayName"?, "locale"?: "en" \| "ar" }` (no `email`: a login with no address, ADR-0083) | `201` made now, `200` already there: `{ "membershipId", "accountId", "employmentId", "login", "emailVerified", "role": "work-employee", "created", "employeeNumber" }` |
| `POST /api/v1/identity/members/{membershipId}/login-invitation` | none | `200` `{ "membershipId", "invitation": "sent" }` |
| `DELETE /api/v1/identity/members/{membershipId}/login-invitation` | none | `200` `{ "membershipId", "invitation": "withdrawn", "rolesRemoved": [...], "membershipEnded", "linksEnded" }` |
| `POST /api/v1/identity/members/{membershipId}/sign-in-block` | none | `200` `{ "membershipId", "blocked": true, "sessionsEnded" }`: a leaver is signed out everywhere and cannot sign in (owner decision 13 Dec 2026) |
| `DELETE /api/v1/identity/members/{membershipId}/sign-in-block` | none | `200` `{ "membershipId", "blocked": false, "sessionsEnded": 0 }`: they sign in again with the password they had |
| `GET /api/v1/identity/member-sign-ins?membershipIds=a,b` | up to 100 membership ids | `200` `{ "members": [{ "membershipId", "membershipStatus", "email", "displayName", "emailVerified", "invitationPending", "accountStatus" }] }` |
| `GET /api/v1/identity/employments/{employmentId}/login` | none | `200` `{ "employmentId", "hasLogin": false }`, or `{ "employmentId", "hasLogin": true, "membershipId", "email", "displayName", "emailVerified", "invitationPending", "accountStatus" }` |

What `POST employee-logins` does, in order, each step idempotent so a retry finishes the job:

1. Never your own account: your own address is refused before Identity is asked
   (`403 work.self_assignment_refused`), and so is any address Identity answers with your account.
   The employment must exist in this organisation (`404 work.employment_not_found`).
2. If the employment already has a login: for the **same** address (compared without case) the
   answer is what the first request made, and nothing is sent; for a **different** address,
   `409 work.employment_has_login`, before Identity is asked, so no account is made and no email
   sent. One employment, one login.
3. Identity adds the sign-in in your organisation with the role `work-employee`, and emails the
   person a link in their language (Arabic or English) to choose their password. Anything more than
   `work-employee` is given on the roles screen.
4. **Only an account nobody uses yet is linked here.** If the address already signs in to Munaxa
   (`exists`, or an existing company sign-in account), Work takes back the role this request gave
   and answers `409 work.login_in_use_elsewhere`: linking a job to somebody who already signs in
   would hand them that job's own payslips and leave without their say. Link such a person from
   their member record instead (`identity.employment-link.manage`), where the change is explicit.
5. In one transaction Work admits that account (or readmits a former member), links it to the
   employment (as the primary job only when they hold no other job), opens the employee portal and
   seeds your organisation's language defaults. The link's audit event names you as the actor.
   If Work refuses at this step (another administrator linked the job a moment earlier), an account
   this request made is withdrawn again at Identity, so no account, role or live link is left over,
   unless another request has meanwhile made that account a member here, in which case it is left
   alone.

`login` is Identity's word for what happened: `invited` (new account, email sent), `reinvited`
(an unused invitation, a fresh link sent, older links stopped working), `already-invited` (emailed
in the last 10 minutes, nothing sent), `company-sign-in` (a new account your company sign-in owns;
no password, no email). `exists` is only ever the answer to a retry of a login that was made here
and has since been used. `emailVerified` is false until the person uses the link.

`displayName` is printable text up to 200 characters, without control characters. Nothing you type
appears in the email; the email names your organisation.

Resend and withdraw are for an invitation nobody has used. Resending stops every earlier link.
Withdrawing stops every link and takes the Work roles away at Identity, then ends the membership and
unlinks the job in Work, so the job has no login and a corrected address can be added. If the person
chose a password in the meantime, Identity refuses (`409 work.login_in_use`) and nothing changes.
A company may add at most 200 new accounts a day (`429 work.login_daily_limit`).

The job card asks `GET employments/{employmentId}/login` to show "Signs in as …": it needs
`identity.membership.read` (no second factor, like the member list), and answers `hasLogin: false`
for a job without a login, for one of another organisation, and for one that does not exist.
`member-sign-ins` leaves memberships of other organisations out, and shows `null` email and name for
a member Identity does not answer about.

Refusals, besides the general ones below:

| Status | Code | Meaning |
| --- | --- | --- |
| 400 | `work.invalid_email` | Identity will not send an invitation to that address |
| 403 | `work.mfa_required` | Sign in again with two-step verification |
| 403 | `work.self_assignment_refused` | You cannot add a login for your own address |
| 404 | `work.employment_not_found` | No such employment here |
| 404 | (none) | No such membership here (resend, withdraw) |
| 409 | `work.employment_has_login` | This employment already has a login for a different person |
| 409 | `work.login_unavailable` | This address cannot be added here: it is disabled here, already signs in elsewhere, or another organisation's company sign-in owns it. One answer for all three, by design |
| 409 | `work.login_in_use` | Resend or withdraw for somebody who has already chosen a password |
| 409 | `work.login_in_use_elsewhere` | The address already signs in to Munaxa; link the job from the member's record instead |
| 429 | `work.invited_recently` | An email went to this address in the last 10 minutes |
| 429 | `work.login_daily_limit` | Your organisation has added its 200 new logins for today |
| 429 | `work.rate_limited` | More than 60 calls a minute from you, or Identity's own limit |
| 503 | `work.invitation_not_sent` | Email cannot be delivered on this deployment |
| 503 | `work.identity_unavailable` | Identity could not answer; retry. Nothing half-done stays wrong: a retry completes it |
| 503 | `work.role_administration_unavailable` | Identity's organisation API is off, or Work's product credential is not set |

### Staff with no email address: employment number and setup code

([ADR-0083](adr/0083-staff-sign-in-with-their-employment-number.md), Identity ADR-0015.) A person
with no email address signs in with your organisation's sign-in name, the job's **employment
number** and their password, in the app and on the sign-in page ("Sign in with your employee
number").

- **Adding a login with no email:** tick "This employee has no email address" on the job card, or send
  `POST /api/v1/identity/employee-logins` without `email`. The answer has `login: "without-email"`
  and `employeeNumber`. Nothing is emailed.
- **Their first password, or a forgotten one:** on the member's sign-in page press **Give a setup
  code**. You see an 8-digit code once, with the organisation and number to type; hand it to the
  person. It works once, for 3 days; a new code replaces the old one. They type it in the app ("First time, or have a setup code from your manager?") or on the sign-in page, then choose their own
  password. You never see their password.
- **Someone with an email address:** they sign in with it. On the job card, **Let them sign in with
  their employment number too** lets them use the job's number as well. Only do this when they ask:
  employment numbers follow each other, so every number given is one more name a stranger can try,
  and after a few wrong tries the number (not the address) is paused for 15 minutes.

| Method and path | Success |
| --- | --- |
| `POST /api/v1/identity/members/{membershipId}/setup-code` | `200 { membershipId, code, expiresAt, organisation, employeeNumber }`, `Cache-Control: no-store` |
| `POST /api/v1/identity/employments/{employmentId}/login/employee-number` | `200 { employmentId, membershipId, employeeNumber, changed }` |

Identity decides and audits: `identity.membership.manage` with a second factor and a sign-in in the
last five minutes for a code (`403 work.setup_code_reauthenticate`: sign in again and retry); only a
person with no email (`409 work.setup_code_has_email`: they use "Forgot your password?"); never your
own login; never an administrator, approver or anyone who lost such a role in the last 30 days
(`409 work.setup_code_privileged`: Munaxa support); 100 codes a day per company
(`429 work.setup_code_limit`); `503 work.setup_code_unavailable` when password reset is off on this
deployment. A number another login already uses is `409 work.employee_number_taken`; a job with no
login is `404 work.employment_has_no_login`.

### Resetting a lost two-step sign-in

For an employee who lost their phone **and** their recovery codes. On the member's sign-in page
(`/access/{membershipId}`), an administrator presses **Reset two-step sign-in**, which calls:

| Method and path                                              | Success                                                                                                  |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| `POST /api/v1/identity/members/{membershipId}/two-step-reset` | `200 { membershipId, twoStep: "reset", notified }` or `200 { membershipId, twoStep: "approval-needed", expiresAt }` |

Identity decides and audits everything (its `docs/runbooks/organisation-roles.md`, "Two-step
reset"): `identity.membership.manage` with a second factor, a sign-in within the last five minutes
(`403 work.two_step_reset_reauthenticate`: sign in again and retry), never your own account
(`work.two_step_self_reset`), never a person who also belongs to another organisation
(`work.two_step_reset_elsewhere`: Munaxa support), nothing to reset (`work.two_step_not_enrolled`),
20 a day per company (`work.two_step_reset_limit`). **Another administrator, a holder of a
sensitive role, or anyone who lost a role in the last 30 days, needs a second administrator** to
press the same button within 24 hours (`approval-needed`; the person is emailed that it was asked
for). The second administrator must have been one before the request, and not made one by the
first (`403 work.two_step_reset_second_admin`). Each press needs its own recent sign-in. The person is signed out everywhere, emailed, and sets two-step up again at
their next sign-in. Check it is really them first, in person or on a number you already have.

Everyone can see how many recovery codes they have left and make a new set from **Recovery codes**
in the header (Identity's page, in Work's colours).

---

## A new customer

**In the cloud: from Munaxa Control (17 Dec 2026).** With `WORK_CLOUD_SETUP=enabled` this
deployment carries out Control's "New customer" by itself (`apps/api/src/cloud-setup`). Every 30
seconds it collects new companies from Control (`CONTROL_PLANE_TOKEN`), and for each one it asks
Identity, as Work's own client (`WORK_CLOUD_SETUP_CLIENT_ID` / `_SECRET`, a `work-` client serving
`*` and listed in Identity's `IDENTITY_OIDC_ORGANISATION_CLIENTS`), for the customer's organisation
and its first administrator (Work roles, `work-org-admin`, the invitation email). It then makes the
company with `app_set_up_cloud_tenant`, the one way the runtime role may write a binding: it only
adds a new tenant for an organisation no tenant is bound to yet, with the owner as its first
member. Control shows the result, or a short code when something was refused
(`ORGANISATION_TAKEN`, `ADMINISTRATOR_EXISTS`, `COMPANY_TAKEN`, `PERSON_EXISTS`, ...). The manual
steps below remain for an environment where it is off.

Munaxa sets a customer up with two operator commands and no chosen password (walkthrough H-1;
Identity's `docs/runbooks/new-work-customer.md`):

1. Identity: `operator-cli work-customer-create --organisation <key> --confirm-organisation <key>
   --organisation-name "<name>" --owner-email <address> --owner-name "<name>" --locale ar|en`, dry
   run first, then with `--apply --reference <ticket>`. It makes the organisation, the Munaxa Work
   roles and the owner's account with `work-org-admin`, and emails the owner a link to choose their
   password. It prints the next command.
2. Work, as the database owner: the printed `pnpm db:bootstrap --platform-user-id <owner sub>
   --platform-tenant-id <organisation id> --confirm-organisation <organisation id> --issuer
   <issuer> --dry-run`, then without `--dry-run`. It binds the new Work tenant to that organisation
   (ADR-0080) and admits the owner. Run it where `PLATFORM_AUTH_ISSUER` is set, so the issuer is
   checked.

The owner then chooses a password from the email, sets up two-step verification at first sign-in
(their role is privileged), and adds everybody else from the product: employees with "Adding an
employee's login", roles on the roles screen.

---

## Removing access

Three different acts, and the difference matters:

| You want to | Do this | Effect |
| ----------- | ------- | ------ |
| Stop somebody working here temporarily | `PATCH /members/:id` with `"transition": "suspend"` | They cannot open any request in this organization. Their other organizations are unaffected. Reversible with `"reinstate"` |
| Record that they have left | `PATCH /members/:id` with `"transition": "end"` | Their portals close and the cover they had arranged is withdrawn, automatically. Their history stays |
| Take away one application | `DELETE /portals/:assignmentId` | Removes an application from their home screen. Does **not** change what they are permitted to do |

Suspending and ending both require a stated reason. Reinstating does not — it restores a state
that already existed, and there is nothing to review later.

**Ending a membership deletes nothing.** Their employment history, their delegations, and every
audit row naming them survive it. That is deliberate: a system that could erase them could not
answer for itself afterwards.

## Giving and taking Munaxa Work roles

What a member may do comes from their **roles**, which Identity keeps. A company administrator
(holding `identity.membership.manage`, which needs two-step verification) changes them here; the
change reaches the member within five seconds, with no restart and no new sign-in (ADR-0081).

| Method and path (under `/api/v1/identity`)        | Success (200)                                                                 |
| ------------------------------------------------- | ----------------------------------------------------------------------------- |
| `GET /work-roles`                                 | `{ "roles": [{ "key", "name", "description" \| null, "requiresMfa" }] }`       |
| `GET /members/{membershipId}/work-roles`          | `{ "membershipId", "identifier", "status", "roles": [{ "key", "assignedAt" }] }` |
| `PUT /members/{membershipId}/work-roles/{roleKey}`    | `{ "membershipId", "role", "changed" }` (`false`: already held)          |
| `DELETE /members/{membershipId}/work-roles/{roleKey}` | `{ "membershipId", "role", "changed" }` (`false`: was not held)          |

`membershipId` is the member's id in this organisation (from `GET /members`); `identifier` is their
sign-in email; `roleKey` starts with `work-`. `requiresMfa` means the member will be asked to set up
two-step verification at their next sign-in.

What Identity refuses, whoever asks (security review of 29 Nov 2026):

- **Your own roles.** You cannot give yourself a role you do not hold; another administrator must.
  You can still take one of yours away, unless it would leave the organisation with no administrator.
- **Preparing and approving the same thing.** One member cannot hold both a role that prepares pay
  or payroll and one that approves, finalises or pays it.
- **A privileged role on an old sign-in.** Giving a role that needs two-step verification asks you to
  confirm it is you first (Identity's "verify again", valid for a few minutes).
- **The last administrator.** No removal, by anybody, may leave the organisation without one.

Work also refuses to give a role to a membership that is suspended or ended (taking one away still
works), allows one administrator 60 role calls a minute, and logs every change it forwarded as
`work.role_administration` with the correlation id Identity's own audit record carries.

Refusals are Problem Details with a `code`:

| Status | `code`                               | Meaning                                                              |
| ------ | ------------------------------------ | -------------------------------------------------------------------- |
| 400    | (none) / `work.invalid_request`      | Not a membership id, or not a Work role key                          |
| 401    | `work.session_inactive`              | The session ended while asking; sign in again                        |
| 403    | `work.mfa_required`                  | This session has not passed two-step verification (see below)        |
| 403    | (none), `Requires identity.membership.manage.` | You do not administer members                              |
| 403    | `work.role_administration_forbidden` | Identity says your account does not administer Work roles            |
| 403    | `work.self_assignment_refused`       | You cannot give yourself a role; ask another administrator           |
| 403    | `work.reauthentication_required`     | Verify again (Identity's step-up), then retry                        |
| 404    | (none) / `work.member_not_found`     | No such member **in this organisation**                              |
| 404    | `work.role_not_found`                | No such Work role in this organisation                               |
| 409    | `work.member_account_disabled`       | Their sign-in account is not active, so no role can be given         |
| 409    | `work.member_not_active`             | The membership is suspended or ended, so no role can be given        |
| 409    | `work.segregation_of_duties`         | They would both prepare and approve the same work                    |
| 409    | `work.last_administrator`            | It would leave the organisation without an administrator             |
| 422    | `work.role_assignment_too_large`     | They hold too many roles to add another; remove one first            |
| 429    | `work.rate_limited`                  | Try again shortly                                                    |
| 503    | `work.identity_unavailable`          | Identity could not answer; try again shortly                         |
| 503    | `work.role_administration_unavailable` | Role administration is not set up for this deployment              |

### Who sees salaries: the salary viewer role

Salaries are seen only by members who hold **`work-salary-viewer`** ("Munaxa Work - salary viewer",
ADR-0088). Without it, nobody sees compensation, payroll runs and results, another person's
payslip, a salary letter or a job offer, whatever other role they hold: an HR administrator,
payroll administrator or payroll approver gets every other screen of their job but no pay. With it,
they get exactly the pay access their job role gives; the salary role on its own opens nothing.
Every employee still sees their own payslip and compensation without it.

Give it on this screen like any other role. It needs two-step verification.

### Two-step verification for sensitive work

Pay, payroll, documents, disciplinary relations, national identifiers and personal details, leave
records, offers, letters that state salary, every export and import, approval routing,
organisation-wide performance and talent, and member administration need a session that passed
two-step verification, whatever role grants them. Without it, the request is refused:

```json
{
  "type": "https://munaxa.com/problems/work/mfa-required",
  "title": "Forbidden",
  "status": 403,
  "code": "work.mfa_required",
  "detail": "This needs two-step verification. Sign in again and complete two-step verification to continue.",
  "mfa": { "signIn": "/api/auth/login?product=work&reason=mfa", "enrol": "/api/auth/mfa/enroll" }
}
```

Send the person to `mfa.signIn`: Identity asks for (or first sets up) the second factor for the
roles that need it. Everything else they hold keeps working meanwhile.

---

## Portals are not permissions

This is the distinction most often collapsed, and it is worth being clear about.

Opening the **manager portal** to somebody says "this organization expects this person to use the
manager application". It says nothing about whether they may approve a particular leave request.
That is a *permission*, and permissions come from Platform's RBAC.

So revoking the manager portal does not revoke anybody's ability to approve anything. If that is
what you need, change their permissions in Platform.

---

## Jobs

A person may hold several jobs here at once — a second contract, a secondment, a role at two
legal entities of the same group. Exactly one is marked as their **main job**, and promoting a
second automatically steps the first down; the database refuses to hold two, so this cannot drift.

Detaching a job never removes the person. Somebody who leaves one of two jobs still works here,
and somebody who leaves their only job still has a leave balance to be paid out.

A job carries its holder's own payslips and leave, so linking is guarded (security review 02,
Addendum 1, P-1). `POST /api/v1/identity/members/{membershipId}/employments` and
`PATCH /api/v1/identity/employments/{linkId}/primary` (`identity.employment-link.manage`) refuse,
changing nothing:

| Status | Reason | Meaning |
| --- | --- | --- |
| 409 | `identity.employment_link_is_caller` | The membership is your own: another administrator links your jobs and makes one your main job |
| 409 | `identity.employment_has_another_login` | Another member already holds this job; unlink it from them first |

**One holder per job (Addendum 2, L-2).** The database keeps at most one live link per job in an
organisation (`employment_link_one_holder_key`), so two administrators adding a login or linking
the same job at the same moment cannot both succeed: the second gets the `409` above, and an
"Add employee login" refused this way withdraws the account it made at Identity, as in step 5.
The index counts a link whoever holds it, so a job still linked to a suspended or departed member
must be unlinked from them before it is given to someone else. The migration that adds the index
(`20261130170000_employment_link_one_holder`) stops, changing nothing, if any job already has two
live links. Prisma then records it as failed: once the duplicates are resolved, run
`prisma migrate resolve --rolled-back 20261130170000_employment_link_one_holder` and deploy again.

**Running these queries so they see every organisation (Addendum 3, L-B).** Both tables are under
FORCE ROW LEVEL SECURITY, which binds the migration owner too, and no role in the deployment
bypasses it. Run as the migration owner with no tenant in context, the queries below return **no
rows whatever the data**, so never read an empty answer from a plain session as "none". Either:

- one organisation: inside a transaction, `select set_config('app.tenant_id', '<tenant id>', true);`
  first, then the query; or
- every organisation, as the migration owner, in a transaction that is always rolled back (FORCE
  comes back with the rollback). The `alter` statements take an exclusive lock on both tables until
  the rollback, and `tenant_membership` is read on every signed-in Work request, so while this
  transaction is open all of Work waits. Run it only as one script (`psql -v ON_ERROR_STOP=1 -f`),
  never by hand line by line, preferably outside working hours, and keep the timeouts below so a
  stuck or forgotten session cannot hold the locks (Addendum 4, L-D). When one organisation is
  enough, use the `set_config` form above instead: it takes no locks.

```sql
begin;
set local lock_timeout = '2s';
set local statement_timeout = '30s';
set local idle_in_transaction_session_timeout = '10s';
alter table employment_link no force row level security;
alter table tenant_membership no force row level security;
-- the query
rollback;
```

The jobs with more than one live link:

```sql
select tenant_id, employment_id, array_agg(membership_id order by linked_at) as holders
  from employment_link
 where status = 'linked' and deleted_at is null
 group by tenant_id, employment_id
having count(*) > 1;
```

and the organisation's administrator decides who keeps each job and unlinks the others.

**Links an administrator made to their own membership (Addendum 2, I-3).** Since Addendum 1 an
administrator cannot link a job to themselves, but a link made before that rule may still attach
an administrator to another person's job. Each link records who created it (`created_by`, the
workforce user for a person), so an operator lists the live links whose holder created them, with
every other member who has ever been linked to the same job:

```sql
select el.tenant_id, el.employment_id, el.id as link_id, m.id as membership_id, el.created_at,
       array(select other.membership_id from employment_link other
              where other.tenant_id = el.tenant_id and other.employment_id = el.employment_id
                and other.membership_id <> el.membership_id) as other_holders
  from employment_link el
  join tenant_membership m on m.id = el.membership_id and m.tenant_id = el.tenant_id
 where el.status = 'linked' and el.deleted_at is null
   and el.created_by = m.workforce_user_id::text
 order by el.tenant_id, el.created_at;
```

Run it as described above, for one organisation or every one. A row is not proof of misuse: a
person setting up their own organisation may link their own job. It is the list to review with
each organisation, starting with rows whose `other_holders` is not empty. Work does not hold
Identity's roles, so whether the creator was an administrator at the time is answered from
Identity's audit (`authz.role.*`) for that person. It lists only links the holder made
themselves: two administrators who linked each other's jobs are not in it, and are found from the
link events' actor in the audit.

Every link change's audit event names the administrator who made it.

---

## Cover and delegation

When somebody will be away, record who acts for them:

```
POST /api/v1/identity/members/:membershipId/delegations
{ "delegateMembershipId": "…", "scope": "leave.approve",
  "effectiveFrom": "2026-09-01T00:00:00.000Z",
  "effectiveTo":   "2026-09-15T00:00:00.000Z",
  "reason": "annual leave" }
```

The delegate must be an active member. Nobody may delegate to themselves — it reads in the
register as arranged cover while arranging none.

Cover is in force strictly between its dates: inclusive at the start, exclusive at the end, so two
consecutive arrangements never overlap. Withdrawing it early takes effect immediately. From Phase
16, Workflow routes approvals using this register.

---

## Language, calendar and direction

Every member has their own language, calendar, time zone and numerals, seeded from the
organization's defaults and changed by them, not by you:

```
PUT /api/v1/identity/members/:membershipId/preferences
{ "language": "ar", "calendar": "hijri", "timeZone": "Asia/Riyadh",
  "numerals": "arabic-indic", "expectedVersion": 3 }
```

Reading direction follows the language and is not separately settable — a right-to-left language
rendered left to right is a broken screen, not a preference somebody holds. Arabic with Western
numerals is a legitimate and common combination, so numerals are chosen independently.

A member's **display name is required in both Arabic and English**. This is refused, not warned
about, and it is refused by the database as well as the application. The alternative is an org
chart that reads correctly in English and shows Latin characters in the middle of an Arabic page,
forever, because nobody was ever asked for the second name.

---

## Concurrent edits

Every change to an existing record carries the version you read (`expectedVersion`). If somebody
else changed it in between, your write is refused with **409 Conflict** rather than silently
overwriting theirs. Reload and decide again — that is the intended workflow, not an error to work
around.

---

## What the status codes mean

| Code | Meaning | What to do |
| ---- | ------- | ---------- |
| 400 | The request was malformed | Fix the payload. The response names the field |
| 401 | Not signed in, or no organization resolved for this account | Sign in; if you are signed in, you may not be an active member of the organization you asked for |
| 403 | Signed in, but lacking the permission | Permissions come from Platform |
| 404 | No such record **in this organization** | Indistinguishable from one that never existed, deliberately |
| 409 | Somebody else changed it first | Reload and retry |
| 422 | Well formed, and the business refused it | Read the message. Resending the same request unchanged will always fail |

Every error is RFC 9457 Problem Details and carries a `requestId` and `correlationId`. Quote them
in a support request: they are what turns a conversation into a log query.

---

## Setting up the organization

Everything below is under `/api/v1/organization`, and none of it is about people.

### Levels come first, and they are yours

Before creating a single unit, decide what your levels are called. This product ships **no**
levels — it offers a suggested set at `GET /organization/standard-unit-types` (company, legal
entity, business unit, branch, division, department, section, team) that you may adopt whole,
adopt partly, edit, or ignore entirely.

```
POST /api/v1/organization/unit-types
{ "code": "region", "name": { "en": "Region", "ar": "منطقة" }, "ordinal": 20,
  "allowedParentCodes": ["company"], "allowedAtRoot": false }
```

A structure of company / region / store is as valid as one using all eight suggestions, and a
structure twelve levels deep of the same kind is valid too. `allowedParentCodes` is your rule
about your own shape; leaving it empty means any parent, which is the honest default.

### Units exist before they are placed

Creating a unit does not put it anywhere. That is deliberate — a branch approved before anybody
decides which region owns it is a real state, and forcing a parent at creation would make you
invent one. `GET /organization/hierarchy` reports such units separately as `unplacedUnitIds`
rather than hiding them.

Placing one is a separate act, and it carries a date:

```
POST /api/v1/organization/units/{unitId}/placement
{ "parentUnitId": "…", "effectiveFrom": "2026-06-01T00:00:00Z" }
```

### Moving a unit never erases where it was

A move closes the period the unit had and opens a new one. Ask for the chart as at any date:

```
GET /api/v1/organization/hierarchy?asOf=2026-03-01T00:00:00Z
```

March's answer stays March's answer, permanently. `GET /organization/units/{id}/placements`
shows the whole history. Back-dating a correction works and does not disturb a later move.

Two things are refused, and both are refusals you want: a unit may not be placed beneath itself
(that is a chart that never finishes drawing), and a placement your own level rules forbid is
declined with the two level names in the message.

### The country belongs to the legal entity, not to you

This is the setting most worth getting right, because getting it wrong produces numbers that look
correct.

```
POST /api/v1/organization/units/{unitId}/legal-entity
{ "countryCode": "SA", "currencyCode": "SAR", "registrationNumber": "1010123456",
  "registeredName": { "en": "Munaxa Arabia Ltd", "ar": "Munaxa العربية المحدودة" },
  "effectiveFrom": "2026-01-01T00:00:00Z" }
```

An organization may hold several registrations in several countries at once, and each part of the
structure is governed by the nearest one above it:

```
GET /api/v1/organization/units/{unitId}/governing-legal-entity?asOf=…
```

That is what end of service, social insurance and wage protection will be computed from. If it
answers with nothing, nothing above that unit is registered — fix the structure rather than
assuming a default, because there is deliberately no default to assume.

**The country cannot be changed afterwards.** An entity that changed country is a different
registration under a different law; register the new one and close the old one, and both remain
answerable.

### Positions, and the headcount you budget

A position is a *role*, not a person, and it is attached to no unit. What is per-unit is the
budgeted headcount, which is proposed and then separately approved:

```
POST  /api/v1/organization/establishment            (budgeted, in draft)
PATCH /api/v1/organization/establishment/{id}/approve
GET   /api/v1/organization/units/{unitId}/establishment?asOf=…
```

The `filled` and `vacant` figures read zero and equal-to-budget today. That is not a bug: filled
counts employment assignments, this product has no employment module yet, and Organization does
not count people. It becomes real in Phase 5 with no change to what you configure.

### Calendars know no holidays

Define the working week — this product has no default, anywhere:

```
POST /api/v1/organization/calendars
{ "code": "CORP", "name": { "en": "Corporate", "ar": "المؤسسي" },
  "timeZone": "Asia/Riyadh", "workingDays": [7, 1, 2, 3, 4],
  "effectiveFrom": "2026-01-01T00:00:00Z" }
```

Weekdays are ISO: Monday is 1, Sunday is 7. Holidays and other exception dates are rows you add:

```
POST /api/v1/organization/calendars/{calendarId}/days
{ "onDate": "2027-03-20", "kind": "holiday",
  "name": { "en": "Eid al-Fitr", "ar": "عيد الفطر" } }
```

Dates are civil dates in the calendar's own time zone, not moments — a holiday is a day in a
place. Recording a date twice replaces the entry rather than adding a second.

### Your organization's own defaults

```
PUT /api/v1/organization/tenant-settings
{ "language": "ar", "calendar": "hijri", "timeZone": "Asia/Riyadh",
  "numerals": "arabic-indic", "invitationValidityDays": 14,
  "defaultPortals": ["employee"] }
```

Submitted whole, because that is what a settings screen sends and a half-applied set is a state
nobody chose. Until you submit it, your organization uses the deployment's defaults — and `GET`
returns nothing rather than those defaults, so you can always tell which of the two you are on.

### Loading a structure you already have

```
POST /api/v1/organization/import
```

The rows may be in any order — a department may appear above the division it belongs to. Every
rule that applies when you create a unit by hand applies here too, so a name missing its Arabic
is refused in an import exactly as it is at the keyboard.

**If an import fails partway, fix the row and run the same file again.** Units that already exist
are reused rather than duplicated, and a unit already sitting where the file says it sits is left
alone. Imports are limited to 2,000 rows; beyond that the request is refused and says so.

`GET /organization/export` returns the whole structure including **every** placement period, not
just today's — an export of only the current shape would be a backup that threw the history away.

### Names are always in two languages

Every name you author — a level, a unit, a legal entity, a centre, a position, a calendar, a
holiday — is required in Arabic *and* English, and is refused without both. This is not
bureaucracy: a name entered once in one language is a name that stays wrong on half your screens
forever, because nobody is ever asked for the other one again.

---

## The people register

### One person, once — and why the product argues with you about it

A Person is a human being, not a job. The same record follows somebody through being hired,
promoted, made a manager, leaving, and coming back four years later.

Creating somebody who looks like an existing record is **refused**, with the candidates. That is
deliberately in your way, because a second record for one human being does not look like an error
afterwards — it looks like a shorter career:

- an end-of-service gratuity computed on four years instead of eleven,
- half a leave balance,
- a loan repaid twice,
- one national identifier registered twice with a social insurance authority.

If they genuinely are different people — two brothers, the same name, the same birthday — re-send
with `acknowledgedDuplicates`, and both are created *and* the pair is queued for review. Nothing is
merged automatically, ever.

The check recognises `أحمد` and `احمد` as one name, and `1234-5678-90` and `1234 5678 90` as one
document.

### The review queue

`GET /api/v1/people/duplicates?status=pending` is the work list. Each entry says *why* the system
suspects a match and how strongly — a shared government identifier is near-certain, a shared mobile
number is strong but families share landlines, a shared name and birthday is the weakest and never
enough on its own.

Deciding is `PATCH /api/v1/people/duplicates/{id}` with `confirmed` or `dismissed`. **Confirming
does not merge them.** Merging is a separate operation with its own permission, because it is
effectively irreversible for every module that has since referenced the record that loses.

A merge is a redirect, not a deletion: the losing record stays, points at the survivor, and refuses
further changes. Everything that ever referenced it still resolves, which is the whole reason a
merge is not a delete.

### Names are dated, and you should date them

A legal name change — marriage, naturalisation, a court correction — is recorded with the date it
took effect, not the date you typed it. `POST /api/v1/people/{id}/names` takes `effectiveFrom`.

Get that date right. A settlement letter, a visa application and a government submission are
documents *about a date*, and they resolve the name in force then. A certificate that arrives three
weeks late is recorded with the date on the certificate, and doing so splits the history correctly
rather than discarding anything recorded since.

`GET /api/v1/people/{id}?asOf=2026-03-01` answers with the name as it stood.

### Who can see what

Permissions here are finer than anywhere else in the product, and that is deliberate. Seeing that
somebody exists, seeing their date of birth, and seeing the number on their passport are three
different permissions.

| If a user lacks | They see |
| --------------- | -------- |
| `people.person.read-sensitive` | The person, with date of birth, place of birth, gender and marital status **absent** — and a flag saying fields were hidden |
| `people.identifier.read-value` | `••••7890` — enough to confirm the right document, not enough to be it |
| `people.identifier.read` | No identifiers section at all, and `withheld` says so |
| `people.note.read` | No notes section at all |

A missing field is **absent**, not blank and not zero. If a screen shows nothing where a date of
birth should be, that is either "not recorded" or "not yours to see", and the response distinguishes
them — check `sensitiveWithheld` and `withheld` before assuming data is missing.

**Grant `people.identifier.read-value` to very few people.** Every use of it is recorded.

### Metadata is not a place for personal data

The `metadata` field on a person is yours: stored, returned, never interpreted. It is also
**excluded from the redaction above**, because the product cannot know what is in it. Do not put a
national identifier, a medical detail or anything else sensitive there — it will be visible to
everybody who can read the person.

### Bulk load

`POST /api/v1/people/import` takes up to 2,000 rows and sends each through the same command a person
would. Two consequences you should plan for:

- **It is not atomic.** A bad row leaves everything before it written. It is, however, *resumable* —
  a person number that already exists is skipped rather than failed — so fix the file and run it
  again.
- **It refuses matches by default**, reporting them rather than writing them. Review those before
  re-running with `acknowledgedDuplicates`, or you will import the duplicates you are trying to
  avoid.

Names are required in Arabic *and* English on every row, exactly as they are on a screen.

### The secret you must set

`PII_MATCH_SECRET` is the key the duplicate check derives its digests from — the reason the product
can find who already holds a national identifier without ever reading one.

- At least 32 characters, random, stored with your other secrets.
- A development default ships so a checkout runs. **Startup refuses it when `NODE_ENV=production`.**
- **Do not rotate it casually.** Rotating invalidates every stored match digest, so the duplicate
  check stops finding existing records until each is re-recorded. Treat it as a long-lived key.

### What the register does not hold

No unit, position, manager, cost centre, shift, salary or attendance. If you are looking for where
somebody works, that is Employment — a different module, referencing this one.

### What it cannot do yet

- **Erasure.** A right-to-erasure request cannot be satisfied by this release. Identity records are
  never destroyed by design, and reconciling that with erasure is a governance decision recorded for
  Phase 21.
- **Answering "who read this person's passport last year".** Each disclosure is written to the
  structured log, so it is alertable, but it is not yet a queryable ledger.
- **A scheduled duplicate sweep.** `POST /api/v1/people/duplicates/rescan/{personId}` re-runs the
  check on demand and is safe to repeat; running it on a timer waits for Phase 24.

---

## Operational checks

| Endpoint | Question it answers | Who asks |
| -------- | ------------------- | -------- |
| `/health/live` | Is the process running? | The orchestrator, to decide whether to restart it |
| `/health/ready` | Can it serve traffic? | The orchestrator, to decide whether to route to it |
| `/health` | What is the state of it and its dependencies? | A person |

These are unauthenticated by design and expose no configuration. They are also unversioned, so an
orchestrator's probe URL survives an API version bump.

**If every business endpoint returns 401,** the most likely cause is that Platform's
authentication adapter has not been configured for this deployment. That is the intended failure
direction — a deployment that forgets it serves nothing rather than serving everything — but it
looks alarming the first time.

**If the application refuses to start** citing row-level security, it is connected as a database
role that could bypass tenant isolation, usually the migration role or a superuser. Connect as
the unprivileged application role. The check exists because that single misconfiguration disables
every tenant policy while every screen keeps working.
