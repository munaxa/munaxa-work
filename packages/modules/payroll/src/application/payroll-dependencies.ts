import type { UnitOfWork } from '@work/kernel';

import type { CountryRulePort } from '../domain/country-rule.js';
import type { StatutoryProfileValidators } from '../domain/statutory-profile.js';
import type { PayrollAudiencePort } from './payroll-audience-port.js';
import type { PayrollStores } from './payroll-ports.js';
import type {
  AttendanceSourcePort,
  Clock,
  CompensationSourcePort,
  EmploymentSourcePort,
  LeaveSourcePort,
  OrganizationSourcePort,
} from './cross-module-ports.js';
import type { PayslipHeaderPort } from './payslip-header-port.js';
import type { LoanSourcePort } from './loan-source-port.js';

/**
 * Everything this module's use cases need, injected once.
 *
 * Handlers are built by factory functions taking this, rather than resolving from a container
 * inside the handler. It costs a line of wiring and buys handlers testable against fakes with no
 * framework present.
 *
 * The five source ports are **ports, not imports of those modules**. Each runs through the owning
 * module's published application service under a bounded service grant (ADR-0043), so running a
 * payroll does not make somebody a reader of the employment register, the attendance log, the leave
 * ledger or the compensation record.
 *
 * `countryRules` is the extension point for statutory calculation. The API composes the country
 * packs of `@work/country-packs` (Jordan first); `noCountryRules` returns nothing for every country
 * and is what tests and pack-less compositions use (ADR-0067). A pack that cannot produce a
 * required figure reports a blocker, which becomes a payroll exception rather than a payslip
 * silently missing its tax.
 *
 * Deliberately absent:
 *
 * **No `ApprovalPort`.** The only adapter is `AutoApprovingPort`, which approves as
 * `system:auto-approval`. An approval is the moment somebody accepts responsibility for what a
 * workforce is about to be paid; recording an adapter as that person would be a false statement in
 * an audit trail (ADR-0045, ADR-0060, D-12).
 *
 * **No `NotificationPort`.** `RecordingNotificationPort` records; it does not deliver. Claiming to
 * notify an approver through an adapter that writes to an array would claim a workflow exists.
 *
 * **No `DocumentPort`, no exchange-rate port, no Finance port, no bank port.** None exists in this
 * repository, and none is invented. Payslip rendering, currency conversion, accounting posting and
 * payment execution are each `NOT VERIFIED`.
 */
export interface PayrollDependencies {
  readonly unitOfWork: UnitOfWork;
  readonly stores: PayrollStores;
  readonly employment: EmploymentSourcePort;
  readonly compensation: CompensationSourcePort;
  readonly attendance: AttendanceSourcePort;
  readonly leave: LeaveSourcePort;
  readonly organization: OrganizationSourcePort;
  /** The statutory extension point; see above. */
  readonly countryRules: CountryRulePort;
  readonly clock: Clock;
  /** Who "me" is for the employee's own payslips. Absent, nobody is, and the list is empty. */
  readonly audience?: PayrollAudiencePort;
  /**
   * The employee details printed on a payslip document (8 Dec 2026). Absent, the document shows
   * the payslip with the details blank.
   */
  readonly payslipHeader?: PayslipHeaderPort;
  /** Loans and advances being repaid (8 Dec 2026). Absent: nothing is owed. */
  readonly loans?: LoanSourcePort;
  /**
   * The countries whose statutory profile can be recorded, each with the pack's validator. A
   * country without one is refused rather than stored unread.
   */
  readonly statutoryProfiles?: StatutoryProfileValidators;
}
