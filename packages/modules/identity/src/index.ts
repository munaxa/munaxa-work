/**
 * Workforce Identity — the business identity of an authenticated Platform user.
 *
 * What this package exports is deliberately narrow: the public contracts other modules may
 * depend on, the composition pieces the API needs to wire the module up, and nothing else.
 * Aggregates, repositories and handlers stay internal — a consumer that could reach them would
 * be a consumer this module can no longer change.
 */

export * from './contracts/index.js';

// Composition — what the API's composition root assembles.
export { identityModule } from './application/identity-module.js';
export {
  IdentityPermissions,
  ALL_IDENTITY_PERMISSIONS,
} from './application/identity-permissions.js';
export type { IdentityPermission } from './application/identity-permissions.js';
export { systemClock } from './application/identity-ports.js';
export type {
  Clock,
  IdentityStores,
  TenantIdentitySettings,
  TenantSettingsPort,
} from './application/identity-ports.js';
export type { IdentityDependencies } from './application/identity-dependencies.js';
export type { MemberPlatformAccount } from './application/member-platform-account.query.js';
export {
  EMPLOYEE_LOGIN_IS_CALLER,
  EMPLOYMENT_HAS_ANOTHER_LOGIN,
  type AddEmployeeLogin,
  type EmployeeLoginAdded,
  type MemberPlatformAccountEntry,
  type MemberPlatformAccounts,
} from './application/employee-login.use-case.js';
export type {
  AccountMembership,
  EmployeeLoginWithdrawn,
  EmploymentLogin,
  EmploymentLoginEntry,
  WithdrawEmployeeLogin,
} from './application/employee-login-withdrawal.use-case.js';
export type { AcceptInvitation } from './application/accept-invitation.use-case.js';
export type {
  AdmitMember,
  RemoveOutsideMember,
} from './application/membership-lifecycle.use-case.js';
export type { DescribeMember } from './application/identity-queries.js';
export { REMOVAL_REASON_MAX } from './application/membership-lifecycle.use-case.js';
export { EMPLOYMENT_LINK_IS_CALLER } from './application/employment-linking.use-case.js';
export {
  MEMBERSHIP_ENDED,
  type LoginMoved,
  type MoveLoginToJob,
} from './application/move-login.use-case.js';
export { unwrapOrThrow } from './api/handler-result.js';
export { AdmitMemberBody } from './api/identity.dto.js';
export { postgresIdentityStores } from './infrastructure/identity-stores.js';
export { PostgresMembershipDirectory } from './infrastructure/membership-directory.js';
export { PostgresNotificationAddressBook } from './infrastructure/notification-address-book.js';
export { ConfiguredTenantSettings } from './infrastructure/tenant-settings.js';

// Transport — the controllers the API mounts, and the request shape its middleware populates.
export { IdentityDispatcher } from './api/identity-dispatcher.js';
export { InvitationsController } from './api/invitations.controller.js';
export { DelegationController } from './api/delegation.controller.js';
export { EmploymentLinkController } from './api/employment-link.controller.js';
export { PortalAccessController } from './api/portal-access.controller.js';
export { MemberProfileController } from './api/member-profile.controller.js';
export { MembersController } from './api/members.controller.js';
export type { AuthenticatedRequest, IdentityRequestContext } from './api/authenticated-request.js';

/**
 * Test infrastructure.
 *
 * Exported deliberately, and named so it cannot be mistaken for production code: the API's
 * endpoint tests need the same stores the module's own tests use, and a fake duplicated in two
 * packages is a fake that will drift from the real repositories in one of them.
 */
export { inMemoryIdentityStores } from './application/in-memory-stores.js';
