# ADR-0082 — A company administrator adds an employee's login through Work, and a person accepts an invitation before they are a member

**Status** Accepted by implementation (the owner may revisit)
**Date** 2026-11-30
**Author** Munaxa Work engineering
**Approval** Pending an independent security review: this change creates sign-in accounts
**Refines** [ADR-0080](0080-grants-are-bound-to-their-organisation-and-sessions-are-checked.md) and [ADR-0081](0081-grants-come-from-introspection-and-sensitive-permissions-need-a-second-factor.md)
**Relates to** munaxa-identity `docs/runbooks/organisation-roles.md` ("Accounts"), `docs/runbooks/new-work-customer.md`

## Context

The new-customer walkthrough of 29 Nov 2026 found:

- **C-1.** Staff could not be given a login. A Work invitation sent no email, and accepting it
  failed with 401 "No tenant resolved": the tenant middleware resolves a tenant from a membership,
  and the person accepting is by definition not a member yet. An engineer created each Munaxa
  account and chose its password; the administrator then admitted each person by a raw account id
  she could not see anywhere. The member list showed no name or address.
- **M-4.** `POST /identity/members` admitted any string, and an account already a member somewhere
  row-level security hides hit the unique key and answered 500.
- **M-7.** The sign-in page did not say "Munaxa Work".

## Decision

1. **"Add employee login" is one guarded flow in Work's API**
   (`POST /api/v1/identity/employee-logins`, contract in `docs/ADMINISTRATION.md`). It needs
   `identity.membership.manage`, so a second factor. Work checks the employment exists here and
   that it has no login for a different address; then asks Identity's organisation API
   (`POST /accounts`, with the administrator's own bearer token and Work's product credential) to
   add the sign-in in the administrator's organisation with `work-employee`; then, in one
   transaction (`identity.add-employee-login`), admits the account, links it to the employment,
   opens the employee portal and seeds preferences. Identity, not Work, makes the account, emails
   the person a link to choose their own password, and audits; nobody chooses or sees a password.
   Every step is idempotent, so a retry after any failure completes the job and duplicates nothing.
   One employment has at most one login: a second, different one is refused before Identity is
   asked, and a race that reaches the database is a 409.
2. **The member list shows sign-in details from Identity** (`GET /identity/member-sign-ins`), and the
   administrator can resend or withdraw an unused invitation. Work resolves each membership to its
   account inside the current tenant first (`identity.member-platform-accounts`), so another
   tenant's membership is never sent to Identity, and Identity answers only for its own
   organisation.
3. **Acceptance is a principal route.** `POST /identity/invitations/{id}/acceptance` runs without a
   resolved tenant, and finds it itself: the tenant **bound** to the token's issuer and
   organisation (`app_bound_tenant_of`, a `SECURITY DEFINER` function owned by the non-login
   `work_membership_resolver`, reading only `tenant_platform_binding`), never one the request
   names. The person's grants are their own from Identity, with sensitive ones withheld without a
   second factor exactly as the tenant middleware does; accepting needs `identity.invitation.accept`
   (in `work-employee`). A person already a member accepts in their tenant's context as before.
4. **The address is Identity's checked one.** Work's session check now also reads `email` from
   Identity's introspection answer, and keeps it only when `email_verified` is `true` and it is
   address-shaped. The principal's `email` is set from that and from nothing else. An account
   without a checked address is refused acceptance (`401 work.email_not_verified`).
5. **Admitting by identifier asks Identity first (M-4).** `POST /identity/members` moved from the
   identity module to the API, which looks the identifier up in the administrator's organisation:
   unknown, disabled or malformed is one neutral `422 work.platform_account_unknown`; a unique-key
   race is `409 work.member_conflict`.
6. **Sign-in links say `product=work` (M-7).** `PLATFORM_SIGN_IN_URL` gains `product=work` when it
   is read, so every sign-in, refresh and sign-out link carries it and Identity titles its page
   "Munaxa Work" and remembers the organisation.
7. **Only an account nobody uses yet, and never the caller's (security review 02, S2-2).** An
   administrator's own address is refused before Identity is asked, and the account Identity
   answers is refused when it is the caller's (`403 work.self_assignment_refused`); the use case
   refuses the caller's own workforce user again (`identity.employee_login_is_caller`). An account
   somebody already signs in with (`exists`, or an existing company sign-in account) is not linked:
   the role the request gave it is taken back and the answer is `409 work.login_in_use_elsewhere`.
   Linking such a person is done from their member record with `identity.employment-link.manage`,
   an explicit, separately granted change. A new link is primary only when the member holds no
   other job, and its event carries the administrator as actor.
8. **Nothing left over (S2-6, S2-7).** When Work refuses after Identity made an account, Work
   withdraws it again (links revoked, roles removed). Withdrawing an unused login also ends the
   membership and unlinks its jobs in Work (`identity.withdraw-employee-login`), so the employment
   has no holder and a corrected address can be added.
9. **The job card's read.** `GET /identity/employments/{employmentId}/login`
   (`identity.membership.read`, query `identity.employment-login`) answers whether a job has a login
   and, if so, the membership and Identity's sign-in details; nothing for a job of another tenant.
10. **The resolvers name `pg_temp` last (S2-3).** `app_memberships_of`, `app_bound_memberships_of`
    and `app_bound_tenant_of` are recreated with `search_path = pg_catalog, public, pg_temp` and
    schema-qualified tables (migration 20261130140000); the two bound ones are no longer PUBLIC and
    are granted to `work_app` and the migration role.
11. **Addendum 1 follow-ups.** The same caller rule now guards `identity.link-employment` and
    `identity.make-employment-primary` (P-1): never the caller's own membership
    (`identity.employment_link_is_caller`), and never a job another active member holds
    (`identity.employment_has_another_login`). The undo of a refused add leaves alone an account
    another request has meanwhile made a member (A1-6, `identity.account-membership`).
12. **Correlation (review N-4).** Work mints its own correlation id for each call to Identity
   (`work:<uuid>`), once per request, and logs it beside the request's own correlation id; a
   client's `x-correlation-id` never reaches Identity's audit.

## Consequences

- The flow needs Identity's organisation API and Work's product credential
  (`IDENTITY_ORGANISATION_API`, `IDENTITY_PRODUCT_CREDENTIAL_WORK` / `IDENTITY_PRODUCT_CREDENTIAL`)
  and email delivery at Identity. Without them it answers 503 with a named code and changes nothing.
- `409 work.login_unavailable` tells an administrator one bit about an address: that it cannot be
  added here. Identity's runbook explains why that is the least any design can say.
- Work's own limiter (60 calls a minute per administrator) is in memory per task, so the effective
  limit grows with the number of tasks (review N-3). The bound that holds across tasks and tenants
  is Identity's: per account, per organisation and per address. A shared limiter in Redis is not
  added here.
- The acceptance route reads one row through a definer function before any tenant context; that
  function answers only "which tenant is bound to this issuer and organisation", which a member of
  that organisation is entitled to learn.

## Not decided here

- **The admin screen.** The routes and codes are the contract; the screen is separate work.
- **Notifying other administrators of a privileged grant (review N-5).** Identity's audit records
  every change; a notification is a product decision for later.
- **Linking a person who has several employments to more than one in one call.** One employment per
  call; a second call for the same address links the same account while nobody has used it.
- **A pending link the person accepts.** For an account already in use, this flow refuses rather
  than asking the person to accept; an acceptance step is a product decision for later.

## Alternatives considered

- **Work creates the account in Identity's database.** Ownership violation. Rejected.
- **Work chooses a temporary password and shows it.** A password someone else knows is not the
  person's. Rejected: Identity emails a link instead.
- **Accept the tenant named in the request.** Anyone could accept into any tenant whose invitation
  id they held. Rejected: the bound tenant is the only one.
- **Match the invitation to the token's unverified address.** An unchecked address is somebody's
  claim. Rejected.
