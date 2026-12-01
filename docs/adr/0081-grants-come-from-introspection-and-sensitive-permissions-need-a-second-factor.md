# ADR-0081 — Work's grants come from Identity's introspection answer, and sensitive permissions need a second factor

**Status** Accepted by implementation (the owner may revisit)
**Date** 2026-11-29
**Author** Munaxa Work engineering
**Approval** Pending an independent security review of this change and munaxa-identity ADR-0009
**Refines** [ADR-0076](0076-cross-product-authorization-contract.md) and [ADR-0080](0080-grants-are-bound-to-their-organisation-and-sessions-are-checked.md)
**Relates to** munaxa-identity ADR-0009 (the same decision, from Identity's side), its `docs/runbooks/organisation-roles.md`

> **Amended 1 Dec 2026 (owner decision; munaxa-identity ADR-0014).** Two-step sign-in is each
> person's choice. `WORK_SENSITIVE_PERMISSIONS_MFA` now defaults to `off` and production accepts
> it: sensitive permissions are usable on a password session unless the deployment sets
> `required`. Who must use a second factor is Identity's `MFA_POLICY`, asked at sign-in; a person
> who turned two-step on is asked for it at every sign-in. The H-5 exposure (pay, payroll,
> identifiers, documents, member administration on a password alone) is accepted by the owner.

## Context

The new-customer walkthrough of 29 Nov 2026 found, among others:

- **C-3 / H-2 / MW-012.** Every grant a person held travelled in the access token's `perms`, in one
  `__Host-mx_session` cookie. Browsers silently drop a cookie over 4,096 bytes, and about 86 Work
  grants fit; Work declares 287 and an HR administrator needs about 200. Two roles signed a person
  out with no error.
- **L-2.** A role could be taken away only with SQL and an Identity restart, and a customer
  administrator could not give or take one at all.
- **H-5.** Pay, payroll, national identifiers, documents and member administration were usable on a
  password alone.

Work already asks Identity about every token it accepts (ADR-0080), at most 5 s apart per token.

## Decision

1. **Grants come from introspection.** Work asks `GET /api/auth/introspect?grants=munaxa-work` and
   takes `grants` from the answer. They pass `workGrantsFrom` and the Work catalogue exactly as
   token grants did (ADR-0076); an answer whose `grants` is not a list of strings is malformed and
   refuses the request; no answer refuses the request (as ADR-0080 already did). Identity issues
   tokens without Work grants (its `IDENTITY_TOKEN_PRODUCT_GRANTS=omit`), so the cookie no longer
   grows with a person's roles, and a role given or taken away is seen within the 5 s session-check
   window with no restart and no new sign-in.
2. **Token grants only by name.** `PLATFORM_AUTH_TOKEN_GRANTS=refuse` (the default) ignores `perms`
   entirely. `accept` reads `perms` when Identity's answer carries no `grants` — for the rollout
   only, while an Identity that predates ADR-0009 is still deployed — and never in addition to them.
   A deployment with the session check disabled (development only, ADR-0080) reads `perms`.
3. **A second factor for sensitive permissions (H-5; widened after the security review, M-1).**
   `isMfaSensitive` (`apps/api/src/identity/mfa-sensitive-permissions.ts`) names them by rule over
   the catalogue, close to deny by default for an HR product: a person's own (`-own`,
   `-about-self`) and their team's (`-team`) are never sensitive; every `export` and `import` is;
   so is every permission in `compensation`, `payroll`, `document` and `relations` except the three
   reads of configuration (`document.type.read`, `relations.category.read`,
   `relations.ladder.read`); `people` is sensitive except the directory entry itself
   (`people.person.read`, `people.person.manage`), tags, capabilities and preferences; and these
   named areas: identity administration (`*.manage`), `leave.read`, `leave.approve`,
   `letter.include-salary`, `recruitment.offer.*`, `workflow.definition.manage`,
   `workflow.group.manage`, `performance.review.read-all`, `performance.talent.*` and
   `performance.calibrate`. The spec asserts the rule's properties and the exact list (83 today).
   `scripts/emit-permission-catalogue.mjs --mfa-sensitive` prints that list; Identity keeps it as
   `artifacts/work-mfa-sensitive-permissions.json` and derives `WORK_PRIVILEGED_ROLES` from it (a
   role is privileged when it holds any of them), so the two cannot drift.
   The tenant middleware withholds them from a session whose token does not say `mfa: true`; the
   rest of the person's grants are unaffected and `currentGrants()` is the usable set.
   `WORK_SENSITIVE_PERMISSIONS_MFA=off` lifts this on a laptop and is refused in production.
   Identity lists the roles that hold such permissions in `MFA_PRIVILEGED_ROLES`, so their holders
   are asked for the factor at sign-in; the two lists are checked against each other by Identity's
   `work-grant-transport.integration.test.ts`.
4. **A refusal says why.** A 403 for a permission that was withheld for want of a second factor is
   Problem Details with `type: https://munaxa.com/problems/work/mfa-required`,
   `code: work.mfa_required` and `mfa: { signIn: "/api/auth/login?product=work&reason=mfa", enrol: "/api/auth/mfa/enroll" }`
   (Identity's routes, on the shared origin). A deliberate `HttpException` may carry its own `code`,
   which the filter passes through when it is a short lower-case name.
5. **The company administrator gives and takes roles through Work** (C-3, L-2):
   `/api/v1/identity/work-roles` and `/api/v1/identity/members/{membershipId}/work-roles[/{roleKey}]`.
   Work requires `identity.membership.manage` (so a second factor), resolves the membership to its
   Platform account inside the current tenant (`identity.member-platform-account`; another tenant's
   member is 404 before Identity is asked), and forwards the administrator's **own** bearer token to
   Identity's organisation role API, which decides again: fresh grants, same organisation, MFA,
   `work-` roles only, audit, cookie size, last administrator. After the security review Identity
   also refuses self-assignment, preparer-with-approver pairs, and a privileged role without a
   recent step-up; Work additionally refuses to give a role to a membership that may not act
   (L-4), limits each administrator to 60 calls a minute (L-1), forwards its correlation id and
   logs `work.role_administration` for every change (L-5), and, with `IDENTITY_PRODUCT_CREDENTIAL`
   configured, sends Work's product credential (`x-munaxa-product-credential`) so Identity can tell
   Work's backend from any other holder of the person's token (M-4).

## Consequences

- Identity being unavailable refuses Work requests, as it already did; it is now also on the
  authorization path.
- **Rollout order.** Platform's stack sets Work `PLATFORM_AUTH_TOKEN_GRANTS=accept` and Identity
  `IDENTITY_TOKEN_PRODUCT_GRANTS=embed` explicitly for non-production, so either image can land
  first; a follow-up sets `refuse` and `omit` once both are deployed. In production `accept` needs
  `PLATFORM_AUTH_TOKEN_GRANTS_UNTIL` and refuses to start after that day; every start with it logs
  a warning, and every fallback to a token's grants is logged (at most one line a minute, with a
  count), since those grants cannot be revoked before the token expires (review M-6, L-3).
- **Production needs Identity's MFA.** Work refuses `WORK_SENSITIVE_PERMISSIONS_MFA=off` in
  production, so production Identity must run `MFA_POLICY=privileged` with the Work roles listed;
  Platform's `prod.tfvars` sets it.
- **Testing changes** when Identity's `MFA_PRIVILEGED_ROLES` gains the Work roles: the Testing
  personas that reach sensitive data must set up two-step verification at their next sign-in.
- A role edited to carry, say, payroll without being listed as privileged still cannot reach payroll
  on a password: Work withholds it whatever role conferred it.
- **Team reads stay on a password (review N-6), deliberately.** `-team` permissions are never
  sensitive, so a manager's password alone reads their team's leave, including a request's
  `justification`, and their team's performance reviews (`leave.read-team`,
  `performance.review.read-team`). A manager approves their team's leave from a phone, often
  without a second factor, and the reads are scoped to their own reports. The owner accepts this;
  company-wide reads (`leave.read`, `performance.review.read-all`) need the factor. Revisit by
  redacting `justification` for team reads without MFA if a customer asks.
- **The rollout window is checked per request (review N-2).** `accept` closes on the day after
  `PLATFORM_AUTH_TOKEN_GRANTS_UNTIL` in a running process, which then reads only Identity's
  answer, as `refuse` does; it does not wait for a restart. The date may be at most 90 days ahead
  of the day the process starts, so a far date cannot leave it on.
- Handlers that refuse in their own words, or answer 404 rather than 403, do not get the
  `work.mfa_required` code; every module's `handler-result.ts` uses the `Requires X.` wording.

## Not decided here

- **One audience per product (L-6).** Tokens still carry every configured audience. Issuing per
  product is a change to Identity's shared session design (its ADR-0009 follow-up). The risk is low:
  Work's grants are no longer in the token at all, and Identity answers them only for `munaxa-work`.
- **A product credential for introspection**, so the grant answer is given only to Work's backend.
  The role routes take one (M-4); introspection, which answers only about the token's own session,
  does not yet.

## Alternatives considered

- **Compact role names in the token.** Work would hold the role catalogue and still not see a change
  before the token expired. Rejected.
- **Work reads Identity's database.** Ownership violation. Rejected (as in ADR-0080).
- **A `@munaxa/auth` change.** Not needed: `perms` is optional and introspection is Identity's route.
- **Trust Identity's MFA enrolment alone.** A role is Identity's word and a permission is Work's; a
  role not listed as privileged would reach payroll on a password. Rejected.
